const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { desktopRoot, launch, until, readStoredState } = require('./electronHarness.cjs');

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
    const trackTotals = {
      [path.join(albumFolder, 'Alpha.mp3')]: { title: 'Alpha', artist: 'Zulu', plays: 7, listeningSeconds: 210 },
      [path.join(albumFolder, 'Beta.mp3')]: { title: 'Beta', artist: 'Beta', plays: 2, listeningSeconds: 60 },
    };
    await writeFile(stateFile, JSON.stringify({ selectedFolderPath: albumFolder, selectedFolderPaths: [albumFolder, mixedFolder], cachedTracks: [], playlists: [{ id: 'saved-selection', name: 'Saved selection', imageUri: null, trackPaths: [path.join(albumFolder, 'Alpha.mp3'), path.join(albumFolder, 'Beta.mp3')] }], playback: null, wrapped: { trackTotals, dailySeconds: {}, dailyTrackTotals: {} } }));
    running = await launch(profile);
    await running.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    const state = async () => await readStoredState(stateFile);
    await until(async () => (await state()).cachedTracks.filter(track => track.durationSeconds > 0).length === 7, 'tagged library metadata');
    const evaluate = expression => running.evaluate(expression);
    const rows = () => evaluate(`[...document.querySelectorAll('.track-copy > span:first-child')].map(span=>span.textContent)`);
    const openFolder = async name => {
      await evaluate(`[...document.querySelectorAll('.sidebar-folder')].find(button=>button.textContent===${JSON.stringify(name)}).click()`);
      await until(() => evaluate(`document.querySelector('.app-header h1')?.textContent===${JSON.stringify(name)}`), 'folder navigation');
    };
    const header = async field => {
      const before = await evaluate(`document.querySelector('[data-sort-field="${field}"]').dataset.sortDirection`);
      await evaluate(`document.querySelector('[data-sort-field="${field}"]').click()`);
      await until(() => evaluate(`document.querySelector('[data-sort-field="${field}"]').dataset.sortDirection!==${JSON.stringify(before)}`), `header sort ${field}`);
    };
    const order = async value => {
      for (let i = 0; i < 5; i++) {
        const before = await evaluate(`document.querySelector('.playback-order-toggle').dataset.playbackOrder`);
        if (before === value) return;
        await evaluate(`document.querySelector('.playback-order-toggle').click()`);
        await until(() => evaluate(`document.querySelector('.playback-order-toggle').dataset.playbackOrder!==${JSON.stringify(before)}`), 'playback icon cycle');
      }
      assert.equal(await evaluate(`document.querySelector('.playback-order-toggle').dataset.playbackOrder`), value);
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

    assert.equal(await evaluate(`document.querySelectorAll('select').length`), 0, 'sorting and playback use no dropdowns');
    assert.equal(await evaluate(`document.querySelector('.context-rail')`), null, 'closed panels must not create a blank grid row above the player');
    assert.ok(await evaluate(`Math.abs(document.querySelector('.content-view').getBoundingClientRect().bottom-document.querySelector('footer').getBoundingClientRect().top)<1`));
    assert.equal(await evaluate(`document.querySelector('footer .now-playing-label')`), null);
    assert.equal(await evaluate(`document.body.innerText.includes('DESKTOP EDITION')`), false);
    assert.equal(await evaluate(`document.querySelector('.sidebar-edition').textContent`), 'DESKTOP');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Create playlist"] span').textContent`), 'Playlist');
    assert.equal(await evaluate(`document.querySelector('[aria-label="Add folder"] span').textContent`), 'Folder');
    assert.equal(await evaluate(`document.querySelector('.workspace-status').textContent`), '7 TRACKS · 2 FOLDERS');
    const assertSinglePlaybackControls = async () => {
      for (const selector of ['[aria-label="Open queue"]', '[data-repeat-mode]', '.playback-order-toggle']) {
        assert.equal(await evaluate(`document.querySelectorAll('${selector}').length`), 1);
        assert.equal(await evaluate(`document.querySelector('footer').contains(document.querySelector('${selector}'))`), true);
      }
    };
    await assertSinglePlaybackControls();
    const repeatAll = await evaluate(`document.querySelector('[data-repeat-mode] svg').innerHTML`);
    await evaluate(`document.querySelector('[data-repeat-mode]').click()`);
    await until(() => evaluate(`document.querySelector('[data-repeat-mode]').dataset.repeatMode==='one'`), 'repeat one toggle');
    assert.notEqual(await evaluate(`document.querySelector('[data-repeat-mode] svg').innerHTML`), repeatAll);
    assert.equal(await evaluate(`document.querySelector('[data-repeat-mode]').getAttribute('aria-label')`), 'Repeat one');
    await evaluate(`document.querySelector('[data-repeat-mode]').click()`);
    await until(() => evaluate(`document.querySelector('[data-repeat-mode]').dataset.repeatMode==='all'`), 'repeat all toggle');
    const sidebar = await evaluate(`(()=>{const folder=getComputedStyle(document.querySelector('.sidebar-folder'));const nav=getComputedStyle(document.querySelector('.nav-item'));return {folder:folder.padding,nav:nav.padding,layout:folder.display}})()`);
    assert.equal(sidebar.folder, sidebar.nav);
    assert.equal(sidebar.layout, 'flex');
    await running.call('DOM.enable');
    await running.call('CSS.enable');
    const documentNode = await running.call('DOM.getDocument');
    const card = await running.call('DOM.querySelector', { nodeId: documentNode.result.root.nodeId, selector: '.folder-card' });
    await running.call('CSS.forcePseudoState', { nodeId: card.result.nodeId, forcedPseudoClasses: ['hover'] });
    await until(() => evaluate(`getComputedStyle(document.querySelector('.folder-card')).color==='rgb(255, 255, 255)'`), 'folder hover transition');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.folder-card small')).color`), 'rgb(255, 255, 255)');
    await running.call('CSS.forcePseudoState', { nodeId: card.result.nodeId, forcedPseudoClasses: [] });

    await evaluate(`[...document.querySelectorAll('nav button')].find(button=>button.textContent==='Saved selection').click()`);
    await until(() => evaluate(`document.querySelector('.app-header h1').textContent==='Saved selection'`), 'playlist heading');
    assert.equal(await evaluate(`document.querySelector('.workspace-status').textContent`), '2 TRACKS');
    assert.equal(await evaluate(`document.querySelector('.library-toolbar').textContent.includes('Saved selection')`), false);
    assert.equal(await evaluate(`document.querySelector('.app-header').contains(document.querySelector('[aria-label="Search library"]'))`), true);
    await assertSinglePlaybackControls();

    await openFolder('Single album');
    assert.equal(await evaluate(`document.querySelector('.workspace-status').textContent`), '4 TRACKS');
    assert.equal(await evaluate(`document.querySelector('.library-toolbar')`), null);
    assert.equal(await evaluate(`document.querySelector('.app-header').contains(document.querySelector('[aria-label="Search library"]'))`), true);
    await assertSinglePlaybackControls();
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="title"]').textContent`), 'TITLE');
    assert.equal(await evaluate(`document.querySelector('.track-columns').firstElementChild.querySelector('[data-sort-field="trackNumber"]')!==null`), true);
    assert.equal(await evaluate(`document.querySelector('.track-row').firstElementChild.className`), 'track-leading');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.track-leading .track-number')).opacity`), '1');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.track-leading .play-hint')).opacity`), '0');
    const firstRow = await running.call('DOM.querySelector', { nodeId: documentNode.result.root.nodeId, selector: '.track-row' });
    await running.call('CSS.forcePseudoState', { nodeId: firstRow.result.nodeId, forcedPseudoClasses: ['hover'] });
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.track-leading .track-number')).opacity`), '0');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.track-leading .play-hint')).opacity`), '1');
    await until(() => evaluate(`getComputedStyle(document.querySelector('.track-row .track-plays')).color==='rgb(255, 255, 255)'`), 'play count hover contrast');
    await running.call('CSS.forcePseudoState', { nodeId: firstRow.result.nodeId, forcedPseudoClasses: [] });
    await expectRows(['Alpha', 'Beta', 'Delta', 'Gamma']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-row .track-plays')].map(span=>span.textContent)`), ['7', '2', '0', '0']);
    assert.equal(await evaluate(`document.querySelector('.track-row .track-album').nextElementSibling.className`), 'track-plays');
    assert.equal(await evaluate(`document.querySelector('.track-row .track-plays').nextElementSibling.className`), 'track-duration');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.track-row .track-plays')).textAlign`), 'center');
    const playSpacing = await evaluate(`(()=>{const row=document.querySelector('.track-row'),album=row.querySelector('.track-album'),plays=row.querySelector('.track-plays').getBoundingClientRect(),time=row.querySelector('.track-duration').getBoundingClientRect();const start=album.getBoundingClientRect().left+parseFloat(getComputedStyle(album).paddingLeft);const middle=plays.left+plays.width/2;return {left:middle-start,right:time.left+time.width/2-middle}})()`);
    assert.ok(Math.abs(playSpacing.left-playSpacing.right)<8, 'Plays should sit between Album and Time rather than beside Time');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-leading .track-number')].map(span=>span.textContent)`), ['10', '2', '3', '1']);
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="trackNumber"]').disabled`), false);
    await header('title');
    await expectRows(['Alpha', 'Beta', 'Delta', 'Gamma']);
    await header('title');
    await expectRows(['Gamma', 'Delta', 'Beta', 'Alpha']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-row .track-plays')].map(span=>span.textContent)`), ['0', '0', '2', '7']);
    await header('title');
    await expectRows(['Alpha', 'Beta', 'Delta', 'Gamma']);
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="title"]').dataset.sortDirection`), 'none');
    await header('title');
    await header('title');
    await evaluate(`document.querySelector('audio').muted=true;[...document.querySelectorAll('.track-row')].find(row=>row.querySelector('.track-copy > span').textContent==='Beta').click()`);
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    await until(() => evaluate(`!document.querySelector('audio').paused`), 'selected song playback');
    await until(async () => (await state()).wrapped.albumTotals?.['one album']?.listeningSeconds > 0, 'album listening persisted');
    const listeningState = await state();
    assert.deepEqual(listeningState.playback.collection, { id: albumFolder, name: 'Single album', kind: 'folder' });
    assert.ok(listeningState.wrapped.collectionTotals[`folder:${albumFolder}`].listeningSeconds > 0);

    await evaluate(`document.querySelector('audio').currentTime=2`);
    await evaluate(`document.querySelector('[aria-label="Pause"]').click()`);
    await until(() => evaluate(`document.querySelector('audio').paused`), 'freeze progress for style checks');
    const progressNode = await running.call('DOM.querySelector', { nodeId: documentNode.result.root.nodeId, selector: '[aria-label="Song progress"]' });
    const progressColors = () => evaluate(`(()=>{const input=document.querySelector('[aria-label="Song progress"]');return {appearance:getComputedStyle(input).appearance,background:getComputedStyle(input).backgroundColor,track:getComputedStyle(input,'::-webkit-slider-runnable-track').backgroundImage,thumb:getComputedStyle(input,'::-webkit-slider-thumb').backgroundColor}})()`);
    const normalProgress = await progressColors();
    assert.equal(normalProgress.appearance, 'none');
    await running.call('CSS.forcePseudoState', { nodeId: progressNode.result.nodeId, forcedPseudoClasses: ['hover'] });
    assert.deepEqual(await progressColors(), normalProgress);
    await running.call('CSS.forcePseudoState', { nodeId: progressNode.result.nodeId, forcedPseudoClasses: ['hover', 'active'] });
    assert.deepEqual(await progressColors(), normalProgress);
    await running.call('CSS.forcePseudoState', { nodeId: progressNode.result.nodeId, forcedPseudoClasses: [] });
    const seekPosition = await evaluate(`(()=>{const rect=document.querySelector('[aria-label="Song progress"]').getBoundingClientRect();return {x:rect.left+rect.width*0.4,y:rect.top+rect.height/2}})()`);
    await running.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...seekPosition, button: 'left', clickCount: 1 });
    await running.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...seekPosition, button: 'left', clickCount: 1 });
    await until(() => evaluate(`parseFloat(document.querySelector('[aria-label="Song progress"]').style.getPropertyValue('--playback-progress'))>30`), 'custom progress fill follows seek');
    await evaluate(`document.querySelector('[aria-label="Play"]').click()`);
    await until(() => evaluate(`!document.querySelector('audio').paused && Boolean(document.querySelector('[aria-label="Pause"]'))`), 'resume playback before checking queue indicator');
    await evaluate(`document.querySelector('.player-bar-actions [aria-label="Open queue"]').click()`);
    await until(() => evaluate(`document.querySelectorAll('.queue-row').length===4`), 'visible queue');
    assert.ok(await evaluate(`Math.abs(document.querySelector('.context-rail').getBoundingClientRect().top-document.querySelector('.content-view').getBoundingClientRect().top)<1`));
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.queue-track-title')].map(span=>span.textContent)`), ['1. Beta', '2. Alpha', '3. Gamma', '4. Delta']);
    assert.equal(await evaluate(`document.querySelectorAll('.queue-move,.queue-current').length`), 0);
    assert.equal(await evaluate(`document.querySelector('.queue-row.current .playing-bars').getAttribute('aria-label')`), 'Playing');
    const queueInsets = await evaluate(`(()=>{const row=document.querySelector('.queue-row.current'),bars=row.querySelector('.playing-bars');const style=getComputedStyle(row);return {left:parseFloat(style.paddingLeft),right:parseFloat(style.paddingRight),gap:row.getBoundingClientRect().right-bars.getBoundingClientRect().right}})()`);
    assert.ok(queueInsets.left >= 8 && queueInsets.right >= 8 && queueInsets.gap >= 8);
    const drag = async (from, to) => {
      await evaluate(`window.__dragData=new DataTransfer();document.querySelectorAll('.queue-row')[${from}].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:window.__dragData}))`);
      await until(() => evaluate(`document.querySelectorAll('.queue-row')[${from}].classList.contains('dragging')`), 'queue drag start');
      await evaluate(`document.querySelectorAll('.queue-row')[${to}].dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.__dragData}))`);
      await until(() => evaluate(`document.querySelectorAll('.queue-row')[${to}].classList.contains('drop-target')`), 'queue drop target');
      await evaluate(`document.querySelectorAll('.queue-row')[${to}].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:window.__dragData}))`);
      await until(() => evaluate(`!document.querySelector('.queue-row.dragging,.queue-row.drop-target')`), 'queue drop completion');
    };
    await drag(3, 1);
    await expectQueue(['Beta', 'Delta', 'Alpha', 'Gamma']);
    await drag(1, 3);
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);

    await openFolder('Mixed albums');
    assert.equal(await evaluate(`document.querySelector('.workspace-status').textContent`), '3 TRACKS');
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="trackNumber"]').disabled`), true);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-leading .track-number')].map(span=>span.textContent)`), ['1', '2', '3']);
    await header('album');
    await expectRows(['Foreign B', 'Foreign A', 'Foreign Missing']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-leading .track-number')].map(span=>span.textContent)`), ['1', '2', '3']);
    await header('album');
    await expectRows(['Foreign A', 'Foreign B', 'Foreign Missing']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.track-leading .track-number')].map(span=>span.textContent)`), ['1', '2', '3']);
    await header('album');
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="album"]').dataset.sortDirection`), 'none');
    await header('album');
    await header('album');
    await order('artist');
    await expectQueue(['Beta', 'Delta', 'Alpha', 'Gamma'], 'artist');
    assert.equal(await evaluate(`document.querySelector('audio').paused`), false);
    assert.ok(await evaluate(`document.querySelector('audio').currentTime`) >= 2);
    await order('shuffle');
    await until(async () => (await state()).playback.mode === 'shuffle', 'shuffle persistence');
    const shuffled = (await state()).playback;
    assert.equal(shuffled.queuePaths[0], path.join(albumFolder, 'Beta.mp3'));
    assert.deepEqual([...shuffled.queuePaths].sort(), songs.map(song => path.join(albumFolder, `${song.title}.mp3`)).sort());
    await order('listed');
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);

    await openFolder('Single album');
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="title"]').dataset.sortDirection`), 'desc');
    await header('trackNumber');
    await expectRows(['Gamma', 'Beta', 'Delta', 'Alpha']);
    await header('trackNumber');
    await expectRows(['Alpha', 'Delta', 'Beta', 'Gamma']);
    await header('trackNumber');
    await expectRows(['Alpha', 'Beta', 'Delta', 'Gamma']);
    await header('trackNumber');
    await header('trackNumber');
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    await order('artist');
    await expectQueue(['Beta', 'Delta', 'Alpha', 'Gamma'], 'artist');
    await running.closeWindow();

    running = await launch(profile);
    await running.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await until(() => evaluate(`document.querySelector('.now-playing-title')?.textContent==='Beta'`), 'restored queue current song');
    assert.equal((await state()).wrapped.trackTotals[path.join(albumFolder, 'Alpha.mp3')].plays, 7);
    assert.equal(await evaluate(`document.querySelector('.playback-order-toggle').dataset.playbackOrder`), 'artist');
    assert.ok((await evaluate(`document.querySelector('.playback-order-toggle').title`)).startsWith('Artist'));
    assert.equal(await evaluate(`document.querySelector('.playback-order-toggle').innerText`), '');
    assert.equal(await evaluate(`document.querySelector('audio').paused`), true);
    await openFolder('Single album');
    await until(() => evaluate(`document.querySelector('[data-sort-field="trackNumber"]')?.dataset.sortDirection==='desc'`), 'saved single-album sort');
    await expectRows(['Alpha', 'Delta', 'Beta', 'Gamma']);
    await openFolder('Mixed albums');
    await expectRows(['Foreign A', 'Foreign B', 'Foreign Missing']);
    assert.equal(await evaluate(`document.querySelector('[data-sort-field="album"]').dataset.sortDirection`), 'desc');
    await order('listed');
    await expectQueue(['Beta', 'Alpha', 'Gamma', 'Delta']);
    assert.equal(await evaluate(`document.querySelector('audio').paused`), true);
    await evaluate(`document.querySelector('.player-bar-actions [aria-label="Open queue"]').click()`);
    await until(() => evaluate(`Boolean(document.querySelector('.queue-row.current .playing-bars'))`), 'paused queue indicator');
    assert.equal(await evaluate(`document.querySelector('.queue-row.current .playing-bars').getAttribute('aria-label')`), 'Paused');
    await evaluate(`document.querySelector('[aria-label="Remove Alpha from queue"]').click()`);
    await expectQueue(['Beta', 'Gamma', 'Delta']);
    await evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='Saved selection').click()`);
    await until(() => evaluate(`document.querySelectorAll('.track-row').length===2`), 'saved playlist');
    await evaluate(`document.querySelector('.track-row').click()`);
    await until(async () => (await state()).wrapped.collectionTotals?.['playlist:saved-selection']?.listeningSeconds > 0, 'playlist listening attribution');
    await openFolder('Mixed albums');
    assert.equal((await state()).playback.collection.kind, 'playlist', 'browsing must not change playback attribution');
    await evaluate(`[...document.querySelectorAll('.nav-item')].find(button=>button.textContent==='WRAPPED').click()`);
    await until(() => evaluate(`document.querySelector('.wrapped-panel')?.textContent.includes('Saved selection')`), 'playlist Wrapped card');
    assert.ok(await evaluate(`document.querySelector('.wrapped-panel').textContent.includes('One album')`));
  } finally {
    await running?.stop();
    await rm(profile, { recursive: true, force: true });
  }
});
