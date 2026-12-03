const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { deflateSync } = require('node:zlib');
const test = require('node:test');
const { launch, until, desktopRoot } = require('./electronHarness.cjs');

function png(size) {
  const crc = bytes => { let n = 0xffffffff; for (const b of bytes) { n ^= b; for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; } return (n ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const label = Buffer.from(type); const header = Buffer.alloc(4); header.writeUInt32BE(data.length); const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc(Buffer.concat([label, data]))); return Buffer.concat([header, label, data, checksum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2;
  const pixels = Buffer.alloc((size * 3 + 1) * size, 140); for (let y = 0; y < size; y++) pixels[y * (size * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

function withCover(audio, image) {
  const data = Buffer.concat([Buffer.from('\x00image/png\x00\x03\x00', 'latin1'), image]);
  const frame = Buffer.alloc(10); frame.write('APIC'); frame.writeUInt32BE(data.length, 4);
  const body = Buffer.concat([frame, data]); const header = Buffer.from([73,68,51,3,0,0,0,0,0,0]);
  for (let i = 0; i < 4; i++) header[9-i] = (body.length >> (7*i)) & 127;
  return Buffer.concat([header, body, audio]);
}

test('large artwork is resized and only visible tracks request it while the library remains scrollable', { timeout: 60000 }, async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mp3fy-artwork-')); let running;
  try {
    const music = path.join(profile, 'Music'); await mkdir(music);
    const image = png(2048); const audio = withCover(await readFile(path.join(desktopRoot, 'tests/fixtures/silence.mp3')), image);
    for (let i = 0; i < 100; i++) await writeFile(path.join(music, `Song ${String(i).padStart(3,'0')}.mp3`), audio);
    await writeFile(path.join(music, 'cover.png'), image);
    await writeFile(path.join(profile, 'mp3fy-desktop-state.json'), JSON.stringify({ selectedFolderPaths: [music], cachedTracks: [], playlists: [], playback: null, wrapped: { trackTotals: {}, dailySeconds: {} } }));
    running = await launch(profile);
    await until(() => running.evaluate(`document.querySelectorAll('.folder-card').length===1`), 'home ready');
    await until(() => running.evaluate(`document.querySelector('.folder-card-art img')?.naturalWidth>0`), 'folder artwork');
    assert.ok(await running.evaluate(`document.querySelector('.folder-card-art img').naturalWidth<=384`));
    await running.evaluate(`document.querySelector('.folder-card').click()`);
    await until(() => running.evaluate(`document.querySelectorAll('.track-row').length===100`), 'all tracks available');
    await until(() => running.evaluate(`document.querySelectorAll('.track-artwork img').length>0`), 'visible artwork');
    assert.ok(await running.evaluate(`document.querySelectorAll('.track-artwork img').length<30`), 'offscreen artwork must not be eagerly loaded');
    await until(() => running.evaluate(`[...document.querySelectorAll('.track-artwork img')].some(img=>img.naturalWidth>0)`), 'decoded artwork');
    assert.ok(await running.evaluate(`[...document.querySelectorAll('.track-artwork img')].every(img=>img.naturalWidth<=384)`));
    const before = await running.evaluate(`document.querySelector('.content-view').scrollTop`);
    await running.evaluate(`document.querySelector('.content-view').scrollTop=1200`);
    await until(() => running.evaluate(`document.querySelector('.content-view').scrollTop>0`), 'scroll during library refresh');
    assert.equal(before, 0);
    await running.evaluate(`document.querySelector('.content-view').scrollTop=0`);
    assert.equal(await running.evaluate(`document.querySelector('.content-view').scrollTop`), 0);
  } finally { await running?.stop(); await rm(profile, { recursive: true, force: true }); }
});
