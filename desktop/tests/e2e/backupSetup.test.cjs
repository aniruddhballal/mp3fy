const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');

test('fresh installations require a backup folder before exposing the library or accepting library writes', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-backup-gate-')); let running;
  try {
    running = await launch(profile, [], { setupBackup: false });
    await until(() => running.evaluate(`Boolean(document.querySelector('.backup-setup button:not(:disabled)'))`), 'required backup setup');
    assert.equal(await running.evaluate(`document.querySelector('.app-shell')`), null);
    assert.equal(await running.evaluate(`document.querySelector('[aria-label="Add folder"]')`), null);
    assert.ok(await running.evaluate(`window.mp3fyDesktop.saveState({selectedFolderPaths:['/tmp']}).then(()=>false,()=>true)`));
    assert.ok(await running.evaluate(`window.mp3fyDesktop.scanFolder('/tmp').then(()=>false,()=>true)`));
    const status = await running.evaluate(`window.mp3fyDesktop.getBackupStatus()`);
    assert.equal(status.folder, null);
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});

test('manual backup reuses the configured path, and normal close saves pending history without a save dialog', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-backup-save-')); let running;
  try {
    running = await launch(profile);
    await until(() => running.evaluate(`Boolean(document.querySelector('.app-shell'))`), 'configured library');
    const wrapped = { trackTotals: { song: { title: 'Song', artist: 'Artist', plays: 4, listeningSeconds: 120 } }, dailySeconds: { '2026-12-03': 120 } };
    await running.evaluate(`window.mp3fyDesktop.saveState({wrapped:${JSON.stringify(wrapped)}})`);
    const destination = await running.evaluate(`window.mp3fyDesktop.exportWrapped('ignored renderer snapshot')`);
    assert.equal(destination, path.join(profile, 'External backup', 'mp3fy-wrapped.json'));
    let saved = JSON.parse(await readFile(destination, 'utf8'));
    assert.equal(saved.wrapped.trackTotals.song.plays, 4);
    wrapped.trackTotals.song.plays = 5;
    await running.evaluate(`window.mp3fyDesktop.saveState({wrapped:${JSON.stringify(wrapped)}})`);
    await running.closeWindow();
    saved = JSON.parse(await readFile(destination, 'utf8'));
    assert.equal(saved.wrapped.trackTotals.song.plays, 5, running.getLogs());
    running = await launch(profile);
    assert.equal((await running.evaluate(`window.mp3fyDesktop.getBackupStatus()`)).folder, path.join(profile, 'External backup'));
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
