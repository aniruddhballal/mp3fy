const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');

const DraggableSongList = 'DraggableSongList';
const native = { FlatList: 'FlatList', Image: 'Image', Modal: 'Modal', Pressable: 'Pressable', StyleSheet: { create: (value) => value }, Text: 'Text', TextInput: 'TextInput', View: 'View' };

function loadScreen(file, initialState) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'screens', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exported = {};
  let stateIndex = 0;
  const mockRequire = (id) => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id === 'react') return { memo: (component) => component, useMemo: (fn) => fn(), useState: () => [initialState[stateIndex++], () => {}] };
    if (id === 'react-native') return native;
    if (id === '../components/DraggableSongList') return { DraggableSongList };
    if (id === '../components/SongThumbnail') return { SongThumbnail: 'SongThumbnail' };
    if (id === '../services/trackMetadata') return { fallbackMetadata: (track) => ({ title: track.name, artist: track.folderName }) };
    if (id === '../styles/appStyles') return { styles: {} };
    if (id === '../config/appVersion') return { APP_VERSION: 'test' };
    return {};
  };
  vm.runInNewContext(code, { exports: exported, require: mockRequire });
  return exported;
}

test('custom playlist rows use the queue drag controls while keeping original song URIs', () => {
  const { CustomPlaylistScreen } = loadScreen('CustomPlaylistScreen.tsx', [false, 'Mix', '', false]);
  const playlist = { id: 'mix', name: 'Mix', imageUri: null, trackUris: ['folder-b/song-b.mp3', 'folder-a/song-a.mp3'] };
  const tracks = [
    { uri: 'folder-a/song-a.mp3', name: 'A', folderName: 'folder-a' },
    { uri: 'folder-b/song-b.mp3', name: 'B', folderName: 'folder-b' },
  ];
  const moved = [];
  const removed = [];
  const played = [];
  const tree = CustomPlaylistScreen({ playlist, tracks, artworkCache: new Map(), onRename() {}, onPickImage() {}, onAdd() {}, onRemove: (uri) => removed.push(uri), onMove: (from, to) => moved.push([from, to]), onDelete() {}, onPlay: (index) => played.push(index) });
  const list = tree.props.children[1];
  assert.equal(list.type, DraggableSongList);
  assert.deepEqual(Array.from(list.props.rows, (row) => row.uri), playlist.trackUris);
  const artwork = list.props.renderLeading(list.props.rows[0]);
  assert.equal(artwork.type, 'SongThumbnail');
  assert.equal(artwork.props.track, tracks[1]);
  assert.equal(artwork.props.size, 44);
  list.props.onMove(1, 0);
  list.props.onRemove('folder-b/song-b.mp3');
  list.props.onPressRow(0);
  assert.deepEqual(moved, [[1, 0]]);
  assert.deepEqual(removed, ['folder-b/song-b.mp3']);
  assert.deepEqual(played, [0]);
});

test('playing queue keeps using the same draggable list', () => {
  const { QueueScreen } = loadScreen('QueueScreen.tsx', [false]);
  const upcoming = [{ uri: 'song-b', title: 'B', artist: 'Artist' }];
  const tree = QueueScreen({ current: { uri: 'song-a', title: 'A', artist: 'Artist' }, upcoming, playing: false, onBack() {}, onMove() {}, onRemove() {}, onClear() {} });
  const list = tree.props.children.find((child) => child?.type === DraggableSongList);
  assert.equal(list.props.rows, upcoming);
  assert.equal(list.props.resetKey, 'song-a');
  assert.equal(list.props.removeFrom, 'queue');
});
