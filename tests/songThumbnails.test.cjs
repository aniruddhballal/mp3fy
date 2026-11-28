const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');

test('thumbnail requests share work and read at most two MP3s concurrently', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/songThumbnails.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const scheduled = [];
  const started = [];
  const resolveRead = new Map();
  const exported = {};
  vm.runInNewContext(code, {
    exports: exported,
    require: (id) => {
      if (id === './trackMetadata') return {
        fallbackMetadata: () => ({}),
        getCachedArtwork: (uri) => uri === 'cached' ? 'file:///cached.jpg' : null,
        loadEmbeddedTrackDetails: (uri) => {
          started.push(uri);
          return new Promise((resolve) => resolveRead.set(uri, resolve));
        },
        materializeArtwork: async (_, uri) => `art:${uri}`,
        rememberCacheValue: (cache, uri, value) => cache.set(uri, value),
      };
      throw new Error(`Unexpected import: ${id}`);
    },
    setTimeout: (callback) => { scheduled.push(callback); },
  });

  const cache = new Map();
  const first = exported.loadSongThumbnail({ uri: 'a' }, cache);
  const duplicate = exported.loadSongThumbnail({ uri: 'a' }, cache);
  const second = exported.loadSongThumbnail({ uri: 'b' }, cache);
  const third = exported.loadSongThumbnail({ uri: 'c' }, cache);
  assert.equal(first, duplicate);
  assert.equal(scheduled.length, 2);
  scheduled.shift()();
  scheduled.shift()();
  assert.deepEqual(started, ['a', 'b']);

  resolveRead.get('a')({ artwork: { bytes: new Uint8Array(1), mime: 'image/jpeg' } });
  assert.equal(await first, 'art:a');
  await new Promise(setImmediate);
  assert.equal(scheduled.length, 1);
  scheduled.shift()();
  assert.deepEqual(started, ['a', 'b', 'c']);
  resolveRead.get('b')({ artwork: null });
  resolveRead.get('c')({ artwork: { bytes: new Uint8Array(1), mime: 'image/jpeg' } });
  assert.equal(await second, null);
  assert.equal(await third, 'art:c');
  assert.equal(await exported.loadSongThumbnail({ uri: 'a' }, cache), 'art:a');
  assert.deepEqual(started, ['a', 'b', 'c']);
  assert.equal(await exported.loadSongThumbnail({ uri: 'cached' }, cache), 'file:///cached.jpg');
  assert.deepEqual(started, ['a', 'b', 'c']);
});
