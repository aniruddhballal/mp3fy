const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { launch, until } = require('./electronHarness.cjs');

test('Wrapped Since changes with every period tab and returns to the actual all-time start', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-period-dates-'));
  let running;
  const key = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const label = day => {
    const [year, month, date] = day.split('-').map(Number);
    return `Since ${date} ${['January','February','March','April','May','June','July','August','September','October','November','December'][month - 1]} ${year}`;
  };
  try {
    const now = new Date();
    const today = key(now);
    const first = `${now.getFullYear() - 1}-10-24`;
    const monday = new Date(now); monday.setDate(now.getDate() - (now.getDay() + 6) % 7);
    await writeFile(path.join(profile, 'mp3fy-desktop-state.json'), JSON.stringify({
      selectedFolderPaths: [], cachedTracks: [], playlists: [], playback: null,
      wrapped: { trackTotals: {}, dailySeconds: { [first]: 30, [today]: 60 } },
    }));
    running = await launch(profile);
    await until(() => running.evaluate(`Boolean([...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED'))`), 'Wrapped navigation');
    await running.evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED').click()`);
    for (const [tab, start] of [
      ['ALL TIME', first], ['TODAY', today], ['THIS WEEK', key(monday)],
      ['THIS MONTH', `${today.slice(0,7)}-01`], ['THIS YEAR', `${today.slice(0,4)}-01-01`], ['ALL TIME', first],
    ]) {
      await running.evaluate(`[...document.querySelectorAll('.wrapped-period')].find(button=>button.textContent===${JSON.stringify(tab)}).click()`);
      await until(() => running.evaluate(`document.querySelector('.wrapped-hero-top span:last-child')?.textContent===${JSON.stringify(label(start))}`), `${tab} date is scoped to its period`);
      assert.equal(await running.evaluate(`document.querySelector('.wrapped-hero-top span:last-child').textContent`), label(start));
    }
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
