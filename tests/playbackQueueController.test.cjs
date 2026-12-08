const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

function controller() {
  const nativeCalls = [], modes = [], saves = [];
  const tracks = ['B - Song B.mp3', 'A - Song A.mp3', 'C - Song C.mp3'].map((name, i) => ({ uri: `song-${i}`, name, folderUri: 'folder', folderName: 'Folder' }));
  const player = {
    currentTime: 204, currentIndex: 0, trackCount: 3, playing: true,
    setQueue(sources, index, preserve) { nativeCalls.push({ uris: sources.map(x => x.uri), index, preserve }); this.currentIndex = index; },
    play() {}, seekTo: async () => {},
    clear() { throw new Error('Must not clear the loaded queue'); },
    add() { throw new Error('Must not add songs individually'); },
    insert() { throw new Error('Must not insert songs individually'); },
    remove() { throw new Error('Must not remove songs individually'); },
  };
  const exported = {};
  const code = ts.transpileModule(fs.readFileSync('src/features/playback/usePlaybackController.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports: exported, setTimeout: () => 1, clearTimeout() {}, require(id) {
    if (id === 'react') return { useCallback: fn => fn, useEffect() {}, useRef: current => ({ current }) };
    if (id === 'expo-file-system') return { File: {} };
    if (id.endsWith('/mediaControls')) return { activateLockScreen() {}, updateLockScreen() {} };
    if (id.endsWith('/trackMetadata')) return { fallbackMetadata: track => ({ title: track.name }) };
    if (id === './playbackOrder') return require('../src/features/playback/playbackOrder.ts');
    if (id === './queueOrder') return require('../src/features/playback/queueOrder.ts');
    if (id === './nativeQueue') return require('../src/features/playback/nativeQueue.ts');
    throw new Error(`Unexpected import ${id}`);
  }});
  const ref = current => ({ current });
  const noop = () => {};
  const result = exported.usePlaybackController({
    player, status: { currentIndex: 0, currentTime: 204, playing: true, duration: 400 },
    folders: [{ uri: 'folder' }], tracks, currentTrack: tracks[0], queue: tracks, upcomingTracks: tracks.slice(1), mode: 'folder', repeatMode: 'all',
    tracker: { restart() {}, flush: async () => {} }, observePlayback() {}, loadArtwork: async () => {},
    savePlayback: playback => saves.push(playback), rememberShuffle() {}, queueTitleFor: track => track.name,
    pendingRestorePosition: ref(null), latestPlayback: ref({ track: tracks[0], mode: 'folder', currentTime: 204 }), restoreTimer: ref(null), shuffleHistory: ref(new Map()), lockScreenTrackUri: ref(null),
    setMode: mode => modes.push(mode), setQueue: noop, setQueueIndex: noop, setRepeatMode: noop, setCurrentTrack: noop, setCurrentMetadata: noop, setCurrentArtwork: noop, setIsArtworkLoading: noop, setNotice: noop, setScreen: noop,
  });
  return { result, tracks, nativeCalls, modes, saves };
}

test('rapid mode toggles advance all four modes even before React rerenders', () => {
  const { result, nativeCalls, modes, saves } = controller();
  for (let i = 0; i < 4; i++) result.updateQueuePreference();
  assert.deepEqual(modes, ['title', 'shuffle', 'listed', 'folder']);
  assert.equal(nativeCalls.length, 4);
  assert.ok(nativeCalls.every(call => call.preserve));
  assert.ok(saves.every(saved => saved.currentTime === 204 && saved.track.uri === 'song-0'));
});

test('song selection and manual queue edits use the native transaction', () => {
  const { result, tracks, nativeCalls } = controller();
  result.playTrack(tracks[1]);
  assert.equal(nativeCalls.length, 1);
  assert.equal(nativeCalls[0].preserve, false);
  assert.equal(nativeCalls[0].uris[nativeCalls[0].index], tracks[1].uri);
  result.reorderUpcoming(0, 1);
  assert.equal(nativeCalls.length, 2);
  assert.equal(nativeCalls[1].preserve, true);
  assert.deepEqual(Array.from(nativeCalls[1].uris), ['song-0', 'song-2', 'song-1']);
});
