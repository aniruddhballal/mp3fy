const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, mkdir, copyFile, readFile, writeFile, rm, readdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');

const desktopRoot = path.resolve(__dirname, '../..');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check, description, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(50);
  }
  throw new Error(`Timed out: ${description}`);
}

async function launch(profile) {
  const flags = [`--user-data-dir=${profile}`, '--remote-debugging-port=0'];
  const packagedApp = process.env.MP3FY_TEST_APP;
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  const child = spawn(packagedApp ? path.resolve(packagedApp) : process.execPath, packagedApp ? flags : [path.join(desktopRoot, 'scripts/start.cjs'), '--', ...flags], {
    cwd: desktopRoot,
    env: environment,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', data => { logs += data; });
  child.stderr.on('data', data => { logs += data; });
  let ws;
  const waitForSubprocesses = async () => {
    if (process.platform !== 'linux') return;
    // Chromium helpers can finish writing caches after the launcher exits.
    // Wait for this isolated process group before deleting its profile.
    await until(async () => {
      const processes = await readdir('/proc');
      const states = await Promise.all(processes.filter(pid => /^\d+$/.test(pid)).map(async pid => {
        try {
          const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
          const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
          return Number(fields[2]) === child.pid && fields[0] !== 'Z';
        } catch { return false; }
      }));
      return !states.some(Boolean);
    }, 'Electron subprocess shutdown');
  };
  const stop = async () => {
    ws?.close();
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      if (process.platform === 'win32') child.kill();
      else process.kill(-child.pid, 'SIGINT');
      await exited;
    }
    await waitForSubprocesses();
  };
  try {
    const port = await until(() => {
      if (child.exitCode !== null) throw new Error(`Electron exited during startup:\n${logs}`);
      return logs.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
    }, 'Electron debugging endpoint');
    const target = await until(async () => {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return targets.find(item => item.type === 'page' && item.title === 'mp3fy');
    }, 'renderer window');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await once(ws, 'open');
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', event => {
      const result = JSON.parse(event.data);
      if (result.id) { pending.get(result.id)?.(result); pending.delete(result.id); }
    });
    const call = (method, params = {}) => new Promise(resolve => {
      const key = ++id;
      pending.set(key, resolve);
      ws.send(JSON.stringify({ id: key, method, params }));
    });
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      assert.ok(!result.result.exceptionDetails, JSON.stringify(result.result.exceptionDetails));
      return result.result.result.value;
    };
    await evaluate(`window.__testPlayCalls=[];(()=>{const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...args){window.__testPlayCalls.push(new Error().stack);return play.apply(this,args)}})()`);
    const closeWindow = async () => {
      void call('Page.close');
      await until(() => child.exitCode !== null || child.signalCode !== null, 'normal window close');
      ws.close();
      await waitForSubprocesses();
    };
    return { evaluate, call, stop, closeWindow, child };
  } catch (error) {
    await stop();
    throw error;
  }
}

for (const withCache of [true, false]) {
test(`cold launch restores playback ${withCache ? 'with' : 'without'} a cached library and survives close/reopen`, { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-restore-'));
  const music = path.join(profile, 'Music');
  const stateFile = path.join(profile, 'mp3fy-desktop-state.json');
  let running;
  try {
    await mkdir(music);
    const fixture = path.join(desktopRoot, 'tests/fixtures/silence.mp3');
    const paths = ['Last song', 'Another song'].map(title => path.join(music, `Regression Artist - ${title}.mp3`));
    for (const file of paths) await copyFile(fixture, file);
    const tracks = paths.map((file, i) => ({ path: file, title: i ? 'Another song' : 'Last song', artist: 'Regression Artist', album: '', trackNumber: '', durationSeconds: null, artworkUri: null, uri: `mp3fy-media://track?path=${encodeURIComponent(file)}` }));
    const wrapped = { trackTotals: { retained: { title: 'Earlier listening', artist: 'Artist', listeningSeconds: 100, plays: 2 } }, dailySeconds: {}, dailyTrackTotals: {} };
    await writeFile(stateFile, JSON.stringify({ selectedFolderPath: music, selectedFolderPaths: [music], cachedTracks: withCache ? tracks : [], playlists: [], playback: { path: paths[0], currentTime: 2, queuePaths: paths, queueIndex: 0, mode: 'listed', repeatMode: 'all' }, wrapped }));

    running = await launch(profile);
    // Duration is absent from the cache: its arrival proves the background scan
    // and metadata refresh have finished, rather than just the cached restore.
    await until(async () => {
      const state = JSON.parse(await readFile(stateFile, 'utf8'));
      return state.cachedTracks.length === 2 && state.cachedTracks.every(track => track.durationSeconds > 0);
    }, 'library metadata refresh');
    let player = await running.evaluate(`({title:document.querySelector('.now-playing-title').textContent,time:document.querySelector('audio').currentTime,paused:document.querySelector('audio').paused})`);
    assert.equal(player.title, 'Last song', 'background scanning must not clear the restored song');
    assert.equal(player.paused, true, 'restoring a song must not autoplay');
    await until(() => running.evaluate('document.querySelector("audio").currentTime >= 1.9'), 'restored seek position');

    await running.evaluate('document.querySelector("audio").muted=true;document.querySelector(".sidebar-folder").click()');
    await running.evaluate(`[...document.querySelectorAll('.track-row')].find(row=>row.querySelector('.track-copy > span').textContent==='Another song').click()`);
    await until(() => running.evaluate('!document.querySelector("audio").paused'), 'play second song');
    await running.evaluate('document.querySelector("audio").currentTime=3');
    await until(async () => {
      const state = JSON.parse(await readFile(stateFile, 'utf8'));
      return state.playback.path === paths[1] && state.playback.currentTime >= 3;
    }, 'persist latest song and position');
    assert.equal(await running.evaluate('document.querySelector("audio").paused'), false);
    await running.closeWindow();
    running = await launch(profile);
    await until(() => running.evaluate(`document.querySelector('.now-playing-title')?.textContent==='Another song' && document.querySelector('audio').currentTime>=2.9`), 'latest song after cold restart');
    assert.equal(await running.evaluate('document.querySelector("audio").paused'), true, JSON.stringify(await running.evaluate('window.__testPlayCalls')));
    const state = JSON.parse(await readFile(stateFile, 'utf8'));
    assert.equal(state.playback.path, paths[1]);
    assert.equal(state.wrapped.trackTotals.retained.listeningSeconds, 100);
    assert.equal(state.wrapped.trackTotals.retained.plays, 2);

    // Explicitly removing the selected folder must clear the whole player,
    // including the stale times that accompanied "Nothing selected" before.
    await running.evaluate(`window.confirm=()=>true;document.querySelector('.sidebar-folder').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))`);
    await until(() => running.evaluate(`document.querySelector('.now-playing-title').textContent==='Nothing selected'`), 'explicit removal clears selection');
    assert.deepEqual(await running.evaluate(`[...document.querySelectorAll('.player-progress > span')].map(span=>span.textContent)`), ['00:00', '00:00']);
    assert.equal(await running.evaluate(`document.querySelector('[aria-label="Song progress"]').disabled`), true);
    assert.equal(await running.evaluate(`document.querySelector('[aria-label="Song progress"]').value`), '0');
  } finally {
    await running?.stop();
    await rm(profile, { recursive: true, force: true });
  }
});
}
