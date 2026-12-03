const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFile, readdir, mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');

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

async function launch(profile, extraFlags = [], { setupBackup = true } = {}) {
  if (setupBackup && !require('node:fs').existsSync(path.join(profile, 'mp3fy-backup-settings.json'))) {
    const folder = path.join(profile, 'External backup');
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(profile, 'mp3fy-backup-settings.json'), JSON.stringify({ folder, lastSavedAt: null }));
  }
  const flags = [`--user-data-dir=${profile}`, '--remote-debugging-port=0', ...extraFlags];
  const packagedApp = process.env.MP3FY_TEST_APP;
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  // E2E profiles explicitly control their backup fixture; never touch a real
  // Windows E:\music installation while running the isolated test suite.
  environment.MP3FY_DISABLE_WINDOWS_DEFAULTS = '1';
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
    return { evaluate, call, stop, closeWindow, child, getLogs: () => logs };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function readStoredState(filename) {
  const state = JSON.parse(await readFile(filename, 'utf8'));
  const databasePath = path.join(path.dirname(filename), 'mp3fy-wrapped.db');
  const { existsSync } = require('node:fs');
  if (existsSync(databasePath)) {
    require('tsx/cjs');
    const { WrappedDatabase } = require('../../src/storage/wrappedDatabase.ts');
    const database = new WrappedDatabase(databasePath, true);
    try { if (database.migrated) state.wrapped = database.load(); } finally { database.close(); }
  }
  return state;
}

module.exports = { desktopRoot, launch, until, readStoredState };
