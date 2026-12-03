const assert = require('node:assert/strict');
const { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { desktopRoot, launch, until, readStoredState } = require('./electronHarness.cjs');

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

    const legacyContents = await readFile(stateFile, 'utf8');
    running = await launch(profile);
    // Duration is absent from the cache: its arrival proves the background scan
    // and metadata refresh have finished, rather than just the cached restore.
    await until(async () => {
      const state = await readStoredState(stateFile);
      return state.cachedTracks.length === 2 && state.cachedTracks.every(track => track.durationSeconds > 0);
    }, 'library metadata refresh');
    assert.equal(await readFile(`${stateFile}.pre-sqlite.json`, 'utf8'), legacyContents, 'migration keeps the exact original state as a backup');
    assert.equal(JSON.parse(await readFile(stateFile, 'utf8')).wrapped, undefined, 'live Wrapped data no longer lives in the library JSON');
    let player = await running.evaluate(`({title:document.querySelector('.now-playing-title').textContent,time:document.querySelector('audio').currentTime,paused:document.querySelector('audio').paused})`);
    assert.equal(player.title, 'Last song', 'background scanning must not clear the restored song');
    assert.equal(player.paused, true, 'restoring a song must not autoplay');
    await until(() => running.evaluate('document.querySelector("audio").currentTime >= 1.9'), 'restored seek position');

    await running.evaluate('document.querySelector("audio").muted=true;document.querySelector(".sidebar-folder").click()');
    await running.evaluate(`[...document.querySelectorAll('.track-row')].find(row=>row.querySelector('.track-copy > span').textContent==='Another song').click()`);
    await until(() => running.evaluate('!document.querySelector("audio").paused'), 'play second song');
    await running.evaluate('document.querySelector("audio").currentTime=3');
    await until(async () => {
      const state = await readStoredState(stateFile);
      return state.playback.path === paths[1] && state.playback.currentTime >= 3;
    }, 'persist latest song and position');
    assert.equal(await running.evaluate('document.querySelector("audio").paused'), false);
    await until(async () => {
      const saved = await readStoredState(stateFile);
      return saved.wrapped.collectionTotals?.[`folder:${music}`]?.listeningSeconds > 0;
    }, 'listening after seek is saved');
    await running.closeWindow();
    running = await launch(profile);
    await until(() => running.evaluate(`document.querySelector('.now-playing-title')?.textContent==='Another song' && document.querySelector('audio').currentTime>=2.9`), 'latest song after cold restart');
    assert.equal(await running.evaluate('document.querySelector("audio").paused'), true, JSON.stringify(await running.evaluate('window.__testPlayCalls')));
    const state = await readStoredState(stateFile);
    assert.equal(state.playback.path, paths[1]);
    assert.deepEqual(state.playback.collection, { id: music, name: 'Music', kind: 'folder' });
    assert.ok(state.wrapped.collectionTotals[`folder:${music}`].listeningSeconds > 0);
    assert.equal(state.wrapped.trackTotals.retained.listeningSeconds, 100);
    assert.equal(state.wrapped.trackTotals.retained.plays, 2);
    assert.equal(await readFile(`${stateFile}.pre-sqlite.json`, 'utf8'), legacyContents, 'restart must not replace the migration backup');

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
