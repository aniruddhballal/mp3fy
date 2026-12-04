const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');

test('Sync is opt-in, exposes a private setup form, and leaves normal navigation usable', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-sync-ui-')); let running;
  try {
    running = await launch(profile);
    await until(() => running.evaluate(`Boolean([...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='SYNC'))`), 'Sync navigation');
    const status = await running.evaluate('window.mp3fyDesktop.cloudStatus()');
    assert.equal(status.configured, false); assert.equal(status.linked, false);
    await running.evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='SYNC').click()`);
    await until(() => running.evaluate(`Boolean(document.querySelector('.cloud-sync-panel input[type="password"]'))`), 'private connection form');
    assert.equal(await running.evaluate(`document.querySelector('.cloud-sync-panel input[type="password"]').autocomplete`), 'off');
    await running.evaluate(`window.__syntheticTrack={path:'/synthetic/song.mp3',title:'Song',artist:'Artist',album:'Album',trackNumber:'1',artworkUri:null,uri:''};window.mp3fyDesktop.recordListening({track:window.__syntheticTrack,seconds:1,day:'2026-12-04',countedPlay:true})`);
    const imported = await running.evaluate(`window.mp3fyDesktop.applyWrappedImport(JSON.stringify({format:'mp3fy-wrapped-desktop',version:1,createdAt:new Date().toISOString(),wrapped:{trackTotals:{'/synthetic/other.mp3':{title:'Other',artist:'Artist',plays:2,listeningSeconds:60}},dailySeconds:{'2026-12-03':60}}}))`);
    assert.equal(imported.state.trackTotals['/synthetic/song.mp3'].plays,1);
    assert.equal(imported.state.trackTotals['/synthetic/other.mp3'].plays,2);
    const state = await running.evaluate('window.mp3fyDesktop.getState()');
    assert.ok(!Object.hasOwn(state, 'cloudSync'));
    await running.call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 850, deviceScaleFactor: 1, mobile: false });
    assert.ok(await running.evaluate(`document.querySelector('.cloud-sync-panel').scrollWidth<=document.querySelector('.cloud-sync-panel').clientWidth+1`));
    await running.evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='HOME').click()`);
    await until(() => running.evaluate(`!document.querySelector('.cloud-sync-panel')`), 'return to library');
    assert.equal((await running.evaluate('window.mp3fyDesktop.cloudStatus()')).configured, false);
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
