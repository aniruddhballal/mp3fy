const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');

test('Wrapped month and year views retain imported aggregates when daily song detail is incomplete', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-archives-ui-')); let running;
  try {
    const now = new Date(); const day = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    const total = seconds => ({ song: { title: 'Historic song', artist: 'Historic artist', plays: 5, listeningSeconds: seconds } });
    const group = seconds => ({ album: { name: 'Historic album', listeningSeconds: seconds } });
    await writeFile(path.join(profile, 'mp3fy-desktop-state.json'), JSON.stringify({ selectedFolderPaths: [], cachedTracks: [], playlists: [], playback: null, wrapped: { trackTotals: total(1000), dailySeconds: { [day]: 400 }, dailyTrackTotals: { [day]: total(100) }, archivedPeriods: { [`year:${day.slice(0,4)}`]: { trackTotals: total(1000), listeningSeconds: 1000, albumTotals: group(1000) }, [`month:${day.slice(0,7)}`]: { trackTotals: total(400), listeningSeconds: 400, albumTotals: group(400) } } } }));
    running = await launch(profile);
    await until(() => running.evaluate(`Boolean([...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED'))`), 'navigation');
    await running.evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED').click()`);
    const select = label => running.evaluate(`[...document.querySelectorAll('.wrapped-period')].find(button=>button.textContent===${JSON.stringify(label)}).click()`);
    await select('THIS YEAR');
    await until(() => running.evaluate(`document.querySelector('.wrapped-total-duration')?.textContent==='16m 40s'`), 'preserved yearly duration');
    assert.ok(await running.evaluate(`document.querySelector('[aria-label="Top 5 artists"]').textContent.includes('16m 40s')`));
    await select('THIS MONTH');
    await until(() => running.evaluate(`document.querySelector('.wrapped-total-duration')?.textContent==='6m 40s'`), 'preserved monthly duration');
    assert.ok(await running.evaluate(`document.querySelector('[aria-label="Top 5 albums"]').textContent.includes('Historic album')`));
    await select('TODAY');
    await until(() => running.evaluate(`document.querySelector('[aria-label="Top 5 songs"]').textContent.includes('1m 40s')`), 'available daily detail remains unmodified');
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
