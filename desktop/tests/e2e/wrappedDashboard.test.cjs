const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');

test('Wrapped displays mobile-style totals, percentages, detailed ranked durations and Indian dates without overflow', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-wrapped-ui-')); let running;
  try {
    const trackTotals = { fission: { title: 'Fission', artist: 'Ludwig Göransson', plays: 16, listeningSeconds: 360 }, other: { title: 'Another song', artist: 'Ludwig Göransson', plays: 1, listeningSeconds: 40 }, second: { title: 'Second artist song', artist: 'Another artist', plays: 1, listeningSeconds: 100 } };
    await writeFile(path.join(profile, 'mp3fy-desktop-state.json'), JSON.stringify({ selectedFolderPaths: [], cachedTracks: [], playlists: [], playback: null, wrapped: { trackTotals, dailySeconds: { '2026-12-03': 500 }, dailyTrackTotals: { '2026-12-03': trackTotals }, albumTotals: { album: { name: 'Oppenheimer (Original Motion Picture Soundtrack)', listeningSeconds: 400 } }, collectionTotals: { folder: { name: 'Oppenheimer', kind: 'folder', listeningSeconds: 400 } } } }));
    running = await launch(profile);
    await running.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
    await until(() => running.evaluate(`Boolean([...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED'))`), 'navigation ready');
    await running.evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED').click()`);
    await until(() => running.evaluate(`document.querySelector('.wrapped-total-duration')?.textContent==='8m 20s'`), 'Wrapped listening totals');
    assert.equal(await running.evaluate(`document.querySelector('.wrapped-hero-stats').textContent`), '18 plays3 songs2 artists');
    assert.ok(await running.evaluate(`document.querySelector('.wrapped-hero-artist').textContent.includes('80%')`));
    assert.ok(await running.evaluate(`document.querySelector('[aria-label="Top 5 songs"]').textContent.includes('16 plays') && document.querySelector('[aria-label="Top 5 songs"]').textContent.includes('6m 0s · 72%')`));
    const date = process.platform === 'linux' ? '3 December 2026' : '03 12 2026';
    assert.ok(await running.evaluate(`document.querySelector('[aria-label="Top 5 best days"]').textContent.includes('${date}')`));
    assert.ok(await running.evaluate(`document.querySelector('.wrapped-hero-top').textContent.includes('Since ${date}')`));
    assert.equal(await running.evaluate(`document.querySelectorAll('.wrapped-ranking').length`), 5);
    for (const width of [1600, 1000, 640]) {
      await running.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      assert.ok(await running.evaluate(`document.querySelector('.wrapped-panel').scrollWidth<=document.querySelector('.wrapped-panel').clientWidth+1`), `Wrapped must fit at ${width}px`);
    }
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
