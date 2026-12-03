const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { desktopRoot, launch, until } = require('./electronHarness.cjs');

function taggedMp3(audio, tags) {
  const frames = Object.entries(tags).map(([name, value]) => {
    const data = Buffer.from(`\x00${value}`, 'latin1');
    const header = Buffer.alloc(10);
    header.write(name);
    header.writeUInt32BE(data.length, 4);
    return Buffer.concat([header, data]);
  });
  const body = Buffer.concat(frames);
  const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) header[9 - i] = (body.length >> (7 * i)) & 0x7f;
  return Buffer.concat([header, body, audio]);
}

test('folder sorts drive wrapped queues, player overrides retain their source, and choices survive restart', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-sort-'));
  const albumFolder = path.join(profile, 'Single album');
  const mixedFolder = path.join(profile, 'Mixed albums');
  const stateFile = path.join(profile, 'mp3fy-desktop-state.json');
  let running;
  try {
    await mkdir(albumFolder);
    await mkdir(mixedFolder);
    const audio = await readFile(path.join(desktopRoot, 'tests/fixtures/silence.mp3'));
    const songs = [
      { title: 'Alpha', artist: 'Zulu', number: '10' },
      { title: 'Beta', artist: 'Beta', number: '2' },
      { title: 'Gamma', artist: 'Alpha', number: '1' },
      { title: 'Delta', artist: 'Gamma', number: '3' },
    ];
    for (const song of songs) await writeFile(path.join(albumFolder, `${song.title}.mp3`), taggedMp3(audio, { TIT2: song.title, TPE1: song.artist, TALB: 'One album', TRCK: song.number }));
    for (const [title, album] of [['Foreign A', 'Z album'], ['Foreign B', 'A album'], ['Foreign Missing', '']]) {
      await writeFile(path.join(mixedFolder, `${title}.mp3`), taggedMp3(audio, { TIT2: title, TPE1: 'Other artist', TALB: album, TRCK: '1' }));
    }
    await writeFile(stateFile, JSON.stringify({ selectedFolderPath: albumFolder, selectedFolderPaths: [albumFolder, mixedFolder], cachedTracks: [], playlists: [], playback: null, wrapped: { trackTotals: {}, dailySeconds: {}, dailyTrackTotals: {} } }));
    running = await launch(profile);
    const state = async () => JSON.parse(await readFile(stateFile, 'utf8'));
    await until(async () => (await state()).cachedTracks.filter(track => track.durationSeconds > 0).length === 7, 'tagged library metadata');
    const evaluate = expression => running.evaluate(expression);
    const rows = () => evaluate(`[...document.querySelectorAll('.track-copy > span:first-child')].map(span=>span.textContent)`);
    const openFolder = async name => {
      await evaluate(`[...document.querySelectorAll('.sidebar-folder')].find(button=>button.textContent===${JSON.stringify(name)}).click()`);
      await until(() => evaluate(`document.querySelector('.folder-label')?.textContent===${JSON.stringify(name)}`), 'folder navigation');
    };
    const select = async (label, value) => {
      await evaluate(`(()=>{const input=document.querySelector('[aria-label="${label}"]');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(() => evaluate(`document.querySelector('[aria-label="${label}"]').value===${JSON.stringify(value)}`), label);
    };
    const expectRows = expected => until(async () => JSON.stringify(await rows()) === JSON.stringify(expected), `list order ${expected}`);
    const queueTitles = saved => saved.playback.queuePaths.map(file => path.basename(file, '.mp3'));
    const expectQueue = async (expected, mode = 'listed') => {
      await until(async () => {
        const saved = await state();
        return saved.playback?.mode === mode && JSON.stringify(queueTitles(saved)) === JSON.stringify(expected);
      }, `queue ${mode}: ${expected}`);
      assert.equal((await state()).playback.queueIndex, 0);
    };

    await openFolder('Single album');
    await expectRows(['Alpha', 'Beta', 'Delta', 'Gamma']);
    assert.equal(await evaluate(`document.querySelector('[value="trackNumber"]').disabled`), false);
    await select('Sort direction', 'desc');
    await expectRows(['Gamma', 'Delta', 'Beta', 'Alpha']);
    await evaluate(`document.querySelector('audio').muted=true;[...document.querySelectorAll('.track-row')].find(row=>row.querySelector('.track-copy > span').textContent==='Beta').click()`);
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    await until(() => evaluate(`!document.querySelector('audio').paused`), 'selected song playback');
    await evaluate(`document.querySelector('audio').currentTime=2`);
    await evaluate(`document.querySelector('.player-bar-actions [aria-label="Open queue"]').click()`);
    await until(() => evaluate(`document.querySelectorAll('.queue-row').length===4`), 'visible queue');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.queue-row > span:first-child')].map(span=>span.textContent)`), ['1. Beta', '2. Alpha', '3. Gamma', '4. Delta']);

    await openFolder('Mixed albums');
    assert.equal(await evaluate(`document.querySelector('[value="trackNumber"]').disabled`), true);
    await select('Sort songs by', 'album');
    await expectRows(['Foreign B', 'Foreign A', 'Foreign Missing']);
    await select('Sort direction', 'desc');
    await expectRows(['Foreign A', 'Foreign B', 'Foreign Missing']);
    await select('Playback order', 'artist');
    await expectQueue(['Beta', 'Delta', 'Alpha', 'Gamma'], 'artist');
    assert.equal(await evaluate(`document.querySelector('audio').paused`), false);
    assert.ok(await evaluate(`document.querySelector('audio').currentTime`) >= 2);
    await select('Playback order', 'shuffle');
    await until(async () => (await state()).playback.mode === 'shuffle', 'shuffle persistence');
    const shuffled = (await state()).playback;
    assert.equal(shuffled.queuePaths[0], path.join(albumFolder, 'Beta.mp3'));
    assert.deepEqual([...shuffled.queuePaths].sort(), songs.map(song => path.join(albumFolder, `${song.title}.mp3`)).sort());
    await select('Playback order', 'listed');
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);

    await openFolder('Single album');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Sort direction"]').value`), 'desc');
    await select('Sort songs by', 'trackNumber');
    await expectRows(['Gamma', 'Beta', 'Delta', 'Alpha']);
    await select('Sort direction', 'desc');
    await expectRows(['Alpha', 'Delta', 'Beta', 'Gamma']);
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    await select('Playback order', 'artist');
    await expectQueue(['Beta', 'Delta', 'Alpha', 'Gamma'], 'artist');
    await running.closeWindow();

    running = await launch(profile);
    await until(() => evaluate(`document.querySelector('.now-playing-title')?.textContent==='Beta'`), 'restored queue current song');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Playback order"]').value`), 'artist');
    assert.equal(await evaluate(`document.querySelector('audio').paused`), true);
    await openFolder('Single album');
    await until(() => evaluate(`document.querySelector('[aria-label="Sort songs by"]')?.value==='trackNumber'`), 'saved single-album sort');
    await expectRows(['Alpha', 'Delta', 'Beta', 'Gamma']);
    await openFolder('Mixed albums');
    await expectRows(['Foreign A', 'Foreign B', 'Foreign Missing']);
    assert.equal(await evaluate(`document.querySelector('[aria-label="Sort songs by"]').value`), 'album');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Sort direction"]').value`), 'desc');
    await select('Playback order', 'listed');
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    assert.equal(await evaluate(`document.querySelector('audio').paused`), true);
  } finally {
    await running?.stop();
    await rm(profile, { recursive: true, force: true });
  }
});
