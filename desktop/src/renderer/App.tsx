import { CloudSyncPanel } from './CloudSyncPanel';
import { songId } from '../../../shared/cloud-sync/protocol';
import type { BackupStatus } from '../storage/wrappedBackup';
import { displayTimestamp } from './datePresentation';
import { importWrappedHistory } from '../wrapped/importHistory';
import { WrappedDashboard } from './WrappedDashboard';
import { backfillWrappedGroups } from '../wrapped/backfill';
import { TrackArtwork } from './TrackArtwork';
import { saveThroughBridge } from '../storage/saveBridge';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DesktopAppState, DesktopPlaylist, DesktopTrack, FolderScanResult } from '../library/types';
import { filterTracks } from '../library/search';
import { canSortByTrackNumber, DEFAULT_LIST_SORT, PLAYLIST_LIST_SORT, effectiveListSort, nextHeaderSort, sortTracks, type ListSort } from '../library/sort';
import { movePlaylistTrack } from '../library/playlistModel';
import { folderDisplayName, isTrackInFolder } from '../library/folderPaths';
import { EMPTY_WRAPPED_STATE, recordListening, type WrappedCollection, wrappedStateForPeriod, wrappedSinceDate, type DesktopWrappedState, type WrappedPeriod } from '../wrapped/wrappedState';
import { exportWrappedBackup } from '../wrapped/backup';
import { buildQueue, canMoveQueueItem, moveQueueItem, nextPlaybackMode, nextQueueIndex, playbackModeLabel, previousQueueIndex, type PlaybackMode, type RepeatMode } from '../playback/queue';
import { playbackShortcut } from './shortcuts';
import type { LyricsResult } from '../lyrics/lyrics';
import { Icon } from './Icon';
import { PlayingBars } from './PlayingBars';
import { trackDurationLabel } from './trackPresentation';
import { SortHeader } from './SortHeader';

const EMPTY_STATE: DesktopAppState = {
  selectedFolderPath: null,
  selectedFolderPaths: [],
  cachedTracks: [],
  playlists: [],
  playback: null,
  wrapped: EMPTY_WRAPPED_STATE,
};

function withoutArtwork(track: DesktopTrack): DesktopTrack {
  return { ...track, artworkUri: null };
}

function playlistId() {
  return `playlist-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function localDayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function App() {
  const desktop = window.mp3fyDesktop;
  const audioRef = useRef<HTMLAudioElement>(null);
  const scanGeneration = useRef(0);
  const restoredPlayback = useRef(false);
  const appState = useRef<DesktopAppState>(EMPTY_STATE);
  const lastPositionSave = useRef(0);
  const shuffleHistory = useRef<string[]>([]);
  const playbackCollection = useRef<WrappedCollection | null>(null);
  const wrappedSession = useRef<{ path: string; seconds: number; lastAudioTime: number; countedPlay: boolean } | null>(null);
  const [stateReady, setStateReady] = useState(false);
  const [folderPaths, setFolderPaths] = useState<string[]>([]);
  const [tracks, setTracks] = useState<DesktopTrack[]>([]);
  const [playlists, setPlaylists] = useState<DesktopPlaylist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeFolderPath, setActiveFolderPath] = useState<string | null>(null);
  const [showHome, setShowHome] = useState(true);
  const [folderArtwork, setFolderArtwork] = useState<Record<string, string | null>>({});
  const [addingTracks, setAddingTracks] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<DesktopTrack | null>(null);
  const [queuePaths, setQueuePaths] = useState<string[]>([]);
  const [queueSourcePaths, setQueueSourcePaths] = useState<string[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [mode, setMode] = useState<PlaybackMode>('listed');
  const [listSorts, setListSorts] = useState<Record<string, ListSort>>({});
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [showQueue, setShowQueue] = useState(false);
  const [draggedQueueIndex, setDraggedQueueIndex] = useState<number | null>(null);
  const [queueDropIndex, setQueueDropIndex] = useState<number | null>(null);
  const [showSync, setShowSync] = useState(false);
  const [showWrapped, setShowWrapped] = useState(false);
  const [wrappedState, setWrappedState] = useState<DesktopWrappedState>(EMPTY_WRAPPED_STATE);
  const [wrappedPeriod, setWrappedPeriod] = useState<WrappedPeriod>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingRestoreTime, setPendingRestoreTime] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [backupRevision, setBackupRevision] = useState(0);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [isDragActive, setIsDragActive] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsBusy, setLyricsBusy] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lyricsPanelRef = useRef<HTMLElement>(null);

  const persistState = useCallback((changes: Partial<DesktopAppState>) => {
    const next = { ...appState.current, ...changes };
    appState.current = next;
    void saveThroughBridge(desktop, next, changes).catch(() => setError('Could not save your library or listening history. Check available disk space and restart the app.'));
  }, [desktop]);

  const activePlaylist = playlists.find((playlist) => playlist.id === activePlaylistId) ?? null;
  const tracksByPath = useMemo(() => new Map(tracks.map(track => [track.path, track])), [tracks]);
  const visibleTracks = useMemo(() => activePlaylist
    ? activePlaylist.trackPaths.map(trackPath => tracksByPath.get(trackPath)).filter((track): track is DesktopTrack => Boolean(track))
    : activeFolderPath ? tracks.filter(track => isTrackInFolder(track.path, activeFolderPath)) : tracks, [activePlaylist, activeFolderPath, tracks, tracksByPath]);
  const queueTracks = useMemo(() => queuePaths.map(trackPath => tracksByPath.get(trackPath)).filter((track): track is DesktopTrack => Boolean(track)), [queuePaths, tracksByPath]);
  const tracksToRender = addingTracks && activePlaylist ? tracks : visibleTracks;
  const sortKey = addingTracks ? 'library' : activePlaylist ? `playlist:${activePlaylist.id}` : activeFolderPath ? `folder:${activeFolderPath}` : 'library';
  const originalListSort = activePlaylist && !addingTracks ? PLAYLIST_LIST_SORT : DEFAULT_LIST_SORT;
  const listSort = effectiveListSort(listSorts[sortKey] ?? originalListSort, tracksToRender);
  const trackNumberSortAvailable = canSortByTrackNumber(tracksToRender);
  const sortedTracks = useMemo(() => sortTracks(tracksToRender, listSort), [tracksToRender, listSort.field, listSort.direction]);
  const filteredTracks = useMemo(() => filterTracks(sortedTracks, searchQuery), [sortedTracks, searchQuery]);
  const playCountKey = filteredTracks.map(track => (wrappedState.trackTotals[track.path] ?? wrappedState.trackTotals[songId(track.path.replace(/\\/g, '/').split('/').pop()!)])?.plays ?? 0).join(',');
  const playCounts = useMemo(() => playCountKey ? playCountKey.split(',').map(Number) : [], [playCountKey]);
  const pageTitle = showSync ? 'Sync' : showHome ? 'Your library' : showWrapped ? 'Wrapped' : activePlaylist?.name ?? (activeFolderPath ? folderDisplayName(activeFolderPath) : 'Your library');
  const pageArtwork = showHome || showWrapped ? null : activePlaylist?.imageUri ?? (activeFolderPath ? folderArtwork[activeFolderPath] : null);
  const playbackProgress = currentTrack && duration > 0 ? Math.max(0, Math.min(100, currentTime / duration * 100)) : 0;
  const today = localDayKey();
  const wrappedViewState = useMemo(() => !showWrapped ? EMPTY_WRAPPED_STATE : wrappedStateForPeriod(wrappedState, wrappedPeriod, today), [showWrapped, wrappedState, wrappedPeriod, today]);
  const wrappedSince = useMemo(() => showWrapped ? wrappedSinceDate(wrappedState, wrappedPeriod, today) : undefined, [showWrapped, wrappedState, wrappedPeriod, today]);
  const activeLyricIndex = lyrics?.kind === 'synced'
    ? lyrics.lines.reduce((active, line, index) => (line.timestampMs <= currentTime * 1000 ? index : active), -1)
    : -1;

  useEffect(() => {
    if (!showLyrics || activeLyricIndex < 0 || !lyricsPanelRef.current) return;
    lyricsPanelRef.current.querySelector<HTMLElement>(`[data-lyric-index="${activeLyricIndex}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeLyricIndex, showLyrics]);

  const persistPlayback = useCallback((track: DesktopTrack | null, currentTime: number, nextQueuePaths = queuePaths, nextQueueIndex = queueIndex, nextMode = mode, nextRepeatMode = repeatMode, nextSourcePaths = queueSourcePaths) => {
    persistState({ playback: track ? {
      path: track.path,
      collection: playbackCollection.current,
      currentTime: Math.max(0, Math.floor(currentTime)),
      queuePaths: nextQueuePaths,
      sourcePaths: nextSourcePaths,
      queueIndex: nextQueueIndex,
      mode: nextMode,
      repeatMode: nextRepeatMode,
    } : null });
  }, [queuePaths, queueIndex, mode, repeatMode, queueSourcePaths, persistState]);

  const savePlayback = (track: DesktopTrack | null, currentTime: number) => {
    persistPlayback(track, currentTime);
  };

  const changeListSort = (nextSort: ListSort) => {
    const nextSorts = { ...listSorts, [sortKey]: nextSort };
    setListSorts(nextSorts);
    persistState({ listSorts: nextSorts });
  };

  const applyScan = (result: FolderScanResult, append = false, explicitFolderPaths?: string[]) => {
    const generation = scanGeneration.current + 1;
    scanGeneration.current = generation;
    const nextFolderPaths = explicitFolderPaths ?? (append ? [...folderPaths, result.folderPath] : [result.folderPath]);
    const uniqueFolderPaths = [...new Set(nextFolderPaths)];
    const known = new Map(tracks.map(track => [track.path, track]));
    const scanned = result.tracks.map(track => known.get(track.path) ?? track);
    const nextTracks = [...new Map((append ? [...tracks, ...scanned] : scanned).map(track => [track.path, track])).values()];
    setFolderPaths(uniqueFolderPaths);
    setTracks(nextTracks);
    persistState({ selectedFolderPath: uniqueFolderPaths[0] ?? null, selectedFolderPaths: uniqueFolderPaths, cachedTracks: nextTracks.map(withoutArtwork) });
    void desktop.loadFolderArtwork(result.folderPath)
      .then((artwork) => setFolderArtwork((current) => ({ ...current, [result.folderPath]: artwork })))
      .catch(() => undefined);

    void (async () => {
      const detailsByPath = new Map<string, DesktopTrack>();
      for (let offset = 0; offset < result.tracks.length; offset += 16) {
        if (generation !== scanGeneration.current) return;
        const batch = await Promise.all(result.tracks.slice(offset, offset + 16).map(track => desktop.loadTrackDetails(track.path)));
        if (generation !== scanGeneration.current) return;
        for (const track of batch) detailsByPath.set(track.path, track);
        const batchByPath = new Map(batch.map(track => [track.path, track]));
        setTracks(current => current.map(track => batchByPath.has(track.path) ? { ...batchByPath.get(track.path)!, artworkUri: track.artworkUri } : track));
        // Yield between batches so scrolling and input do not wait for a full scan.
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
      }
      if (generation !== scanGeneration.current) return;
      const merged = nextTracks.map(track => detailsByPath.get(track.path) ?? track);
      const enrichedWrapped = backfillWrappedGroups(appState.current.wrapped, merged, uniqueFolderPaths);
      setWrappedState(enrichedWrapped);
      persistState({ cachedTracks: merged.map(withoutArtwork), wrapped: enrichedWrapped });
    })().catch(() => setError('Some track metadata could not be refreshed. Your saved library is still available.'));
  };

  const chooseFolder = async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await desktop.chooseFolder();
      if (result) {
        applyScan(result, true);
        setShowSync(false);
    setShowHome(true);
        setActiveFolderPath(null);
        setActivePlaylistId(null);
      }
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : 'Could not scan that folder.');
    } finally {
      setIsLoading(false);
    }
  };

  const chooseParentFolder = async () => {
    setIsLoading(true);
    setError('');
    try {
      const results = await desktop.chooseParentFolder();
      if (results === null) return;
      if (!results.length) { setError('No music subfolders found. Choose a parent containing folders with MP3 files.'); return; }
      const additions = results.filter(result => !folderPaths.includes(result.folderPath));
      if (!additions.length) { setError('These music folders are already in your library.'); return; }
      applyScan({ folderPath: additions[0].folderPath, tracks: additions.flatMap(result => result.tracks) }, true, [...folderPaths, ...additions.map(result => result.folderPath)]);
      for (const result of additions.slice(1)) {
        void desktop.loadFolderArtwork(result.folderPath)
          .then(artwork => setFolderArtwork(current => ({ ...current, [result.folderPath]: artwork })))
          .catch(() => undefined);
      }
      setShowSync(false);
    setShowHome(true);
      setShowWrapped(false);
      setActiveFolderPath(null);
      setActivePlaylistId(null);
      setAddingTracks(false);
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : 'Could not scan those folders.');
    } finally {
      setIsLoading(false);
    }
  };

  const removeFolder = (folderToRemove: string) => {
    if (!window.confirm(`Remove folder "${folderDisplayName(folderToRemove)}" from mp3fy? Your MP3 files will not be changed.`)) return;
    const nextFolderPaths = folderPaths.filter((folder) => folder !== folderToRemove);
    const nextTracks = tracks.filter((track) => !isTrackInFolder(track.path, folderToRemove));
    const nextPathStillLoaded = currentTrack && nextTracks.some((track) => track.path === currentTrack.path);
    if (!nextPathStillLoaded) {
      audioRef.current?.pause();
      setCurrentTrack(null);
      setIsPlaying(false);
      setQueuePaths([]);
      setQueueSourcePaths([]);
      setQueueIndex(-1);
      persistState({ playback: null });
    } else if (currentTrack) {
      const available = new Set(nextTracks.map(track => track.path));
      const nextQueuePaths = queuePaths.filter(trackPath => available.has(trackPath));
      const nextSourcePaths = queueSourcePaths.filter(trackPath => available.has(trackPath));
      const nextQueueIndex = nextQueuePaths.indexOf(currentTrack.path);
      setQueuePaths(nextQueuePaths);
      setQueueSourcePaths(nextSourcePaths);
      setQueueIndex(nextQueueIndex);
      persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, nextQueueIndex, mode, repeatMode, nextSourcePaths);
    }
    setFolderPaths(nextFolderPaths);
    setTracks(nextTracks);
    if (activeFolderPath === folderToRemove) {
      setActiveFolderPath(null);
      setShowSync(false);
    setShowHome(true);
    }
    setFolderArtwork((current) => {
      const next = { ...current };
      delete next[folderToRemove];
      return next;
    });
    persistState({ selectedFolderPath: nextFolderPaths[0] ?? null, selectedFolderPaths: nextFolderPaths, cachedTracks: nextTracks.map(withoutArtwork) });
  };

  const handleDrop = async (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const droppedPath = desktop.getPathForFile(file);
    if (!droppedPath) {
      setError('Could not read the dropped folder.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      applyScan(await desktop.scanFolder(droppedPath), true);
    } catch (scanError) {
      setError(scanError instanceof Error ? 'Drop a folder containing MP3 files.' : 'Could not scan the dropped folder.');
    } finally {
      setIsLoading(false);
    }
  };

  const loadLyrics = async () => {
    if (!currentTrack) return;
    setLyricsBusy(true);
    try {
      const result = await desktop.fetchLyrics({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        duration: audioRef.current?.duration,
      });
      setLyrics(result);
      setShowLyrics(true);
    } catch {
      setLyrics({ kind: 'error', message: "We couldn't load the lyrics right now. Please try again." });
      setShowLyrics(true);
    } finally {
      setLyricsBusy(false);
    }
  };

  const startTrack = useCallback((track: DesktopTrack, nextQueuePaths: string[], nextQueueIndex: number, nextMode = mode, nextSourcePaths = queueSourcePaths) => {
    audioRef.current?.pause();
    if (currentTrack?.path === track.path && audioRef.current) audioRef.current.currentTime = 0;
    setPendingRestoreTime(null);
    setCurrentTrack(track);
    setCurrentTime(0);
    setDuration(track.durationSeconds ?? 0);
    setQueuePaths(nextQueuePaths);
    setQueueIndex(nextQueueIndex);
    wrappedSession.current = { path: track.path, seconds: 0, lastAudioTime: 0, countedPlay: false };
    persistPlayback(track, 0, nextQueuePaths, nextQueueIndex, nextMode, repeatMode, nextSourcePaths);
    window.setTimeout(() => void audioRef.current?.play().catch(() => undefined), 0);
  }, [currentTrack?.path, mode, queueSourcePaths, repeatMode, persistPlayback]);

  const playTrack = useCallback((track: DesktopTrack) => {
    playbackCollection.current = activePlaylist ? { id: activePlaylist.id, name: activePlaylist.name, kind: 'playlist' } : activeFolderPath ? { id: activeFolderPath, name: folderDisplayName(activeFolderPath), kind: 'folder' } : null;
    const built = buildQueue(filteredTracks, track, 'listed');
    const nextQueuePaths = built.tracks.map((item) => item.path);
    const nextSourcePaths = filteredTracks.map(item => item.path);
    setQueueSourcePaths(nextSourcePaths);
    setMode('listed');
    startTrack(track, nextQueuePaths, built.index, 'listed', nextSourcePaths);
  }, [filteredTracks, startTrack, activePlaylist, activeFolderPath]);

  const playNext = () => {
    if (!queueTracks.length) {
      if (filteredTracks.length) playTrack(filteredTracks[0]);
      return;
    }
    const nextIndex = nextQueueIndex(queueIndex, queueTracks.length, repeatMode);
    if (nextIndex >= 0) startTrack(queueTracks[nextIndex], queuePaths, nextIndex);
  };

  const playPrevious = () => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      if (currentTrack) savePlayback(currentTrack, 0);
      return;
    }
    if (!queueTracks.length) return;
    const previousIndex = previousQueueIndex(queueIndex, queueTracks.length);
    if (previousIndex >= 0) startTrack(queueTracks[previousIndex], queuePaths, previousIndex);
  };

  const changePlaybackMode = (nextMode: PlaybackMode) => {
    setMode(nextMode);
    if (!currentTrack) return;
    const source = queueSourcePaths.length ? queueSourcePaths : queuePaths;
    const sourceTracks = source.map(trackPath => tracks.find(track => track.path === trackPath)).filter((track): track is DesktopTrack => Boolean(track));
    const built = buildQueue(sourceTracks, currentTrack, nextMode, shuffleHistory.current);
    const nextQueuePaths = built.tracks.map((track) => track.path);
    if (nextMode === 'shuffle') shuffleHistory.current = nextQueuePaths;
    setQueuePaths(nextQueuePaths);
    setQueueIndex(built.index);
    persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, built.index, nextMode, repeatMode);
  };

  const toggleRepeatMode = () => {
    const nextRepeatMode: RepeatMode = repeatMode === 'all' ? 'one' : 'all';
    setRepeatMode(nextRepeatMode);
    if (currentTrack) persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, queuePaths, queueIndex, mode, nextRepeatMode);
  };

  const removeQueueItem = (index: number) => {
    if (index === queueIndex || index < 0 || index >= queuePaths.length) return;
    const nextQueuePaths = queuePaths.filter((_, itemIndex) => itemIndex !== index);
    const nextQueueIndex = index < queueIndex ? queueIndex - 1 : queueIndex;
    const nextRepeatMode: RepeatMode = nextQueuePaths.length <= 1 ? 'one' : repeatMode;
    setQueuePaths(nextQueuePaths);
    const nextSourcePaths = queueSourcePaths.filter(trackPath => trackPath !== queuePaths[index]);
    setQueueSourcePaths(nextSourcePaths);
    setQueueIndex(nextQueueIndex);
    setRepeatMode(nextRepeatMode);
    if (currentTrack) persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, nextQueueIndex, mode, nextRepeatMode, nextSourcePaths);
  };

  const clearQueue = () => {
    if (!currentTrack || !window.confirm('Clear the upcoming queue? The current song will remain.')) return;
    const nextQueuePaths = [currentTrack.path];
    setQueuePaths(nextQueuePaths);
    setQueueSourcePaths(nextQueuePaths);
    setQueueIndex(0);
    setRepeatMode('one');
    persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, 0, mode, 'one', nextQueuePaths);
  };

  const reorderQueue = (from: number, to: number) => {
    const nextQueuePaths = moveQueueItem(queuePaths, queueIndex, from, to);
    if (nextQueuePaths.every((path, index) => path === queuePaths[index])) return;
    setQueuePaths(nextQueuePaths);
    if (currentTrack) persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, queueIndex, mode, repeatMode);
  };

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  };

  const seekTo = (nextTime: number) => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || !Number.isFinite(nextTime)) return;
    audio.currentTime = Math.max(0, Math.min(nextTime, Number.isFinite(audio.duration) ? audio.duration : nextTime));
    setCurrentTime(audio.currentTime);
    if (wrappedSession.current) wrappedSession.current.lastAudioTime = audio.currentTime;
    savePlayback(currentTrack, audio.currentTime);
  };

  const createPlaylist = () => {
    const name = window.prompt('Playlist name');
    if (!name?.trim()) return;
    const nextPlaylist: DesktopPlaylist = { id: playlistId(), name: name.trim(), imageUri: null, trackPaths: [] };
    const nextPlaylists = [...playlists, nextPlaylist];
    setPlaylists(nextPlaylists);
    setActivePlaylistId(nextPlaylist.id);
    setActiveFolderPath(null);
    setShowSync(false);
    setShowHome(false);
    setShowWrapped(false);
    setAddingTracks(true);
    persistState({ playlists: nextPlaylists });
  };

  const deletePlaylist = () => {
    if (!activePlaylist || !window.confirm(`Delete playlist "${activePlaylist.name}"?`)) return;
    const nextPlaylists = playlists.filter((playlist) => playlist.id !== activePlaylist.id);
    setPlaylists(nextPlaylists);
    setActivePlaylistId(null);
    setAddingTracks(false);
    persistState({ playlists: nextPlaylists });
  };

  const renamePlaylist = () => {
    if (!activePlaylist) return;
    const name = window.prompt('Playlist name', activePlaylist.name);
    if (!name?.trim()) return;
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, name: name.trim() } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  };

  const changePlaylistImage = async () => {
    if (!activePlaylist) return;
    const imageUri = await desktop.chooseImage();
    if (!imageUri) return;
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, imageUri } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  };

  const updatePlaylistTracks = useCallback((trackPath: string, add: boolean) => {
    if (!activePlaylist) return;
    const nextPaths = add
      ? [...activePlaylist.trackPaths, trackPath]
      : activePlaylist.trackPaths.filter((path) => path !== trackPath);
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, trackPaths: nextPaths } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  }, [activePlaylist, playlists, persistState]);

  const moveTrackInPlaylist = useCallback((trackPath: string, offset: -1 | 1) => {
    if (!activePlaylist) return;
    const nextPaths = movePlaylistTrack(activePlaylist.trackPaths, trackPath, offset);
    if (nextPaths.every((path, index) => path === activePlaylist.trackPaths[index])) return;
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, trackPaths: nextPaths } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  }, [activePlaylist, playlists, persistState]);

  const openHome = () => {
    setShowSync(false);
    setShowHome(true);
    setShowWrapped(false);
    setActivePlaylistId(null);
    setActiveFolderPath(null);
    setAddingTracks(false);
    setSearchQuery('');
  };

  const openFolder = (folderPath: string) => {
    setShowSync(false);
    setShowHome(false);
    setShowWrapped(false);
    setActivePlaylistId(null);
    setActiveFolderPath(folderPath);
    setAddingTracks(false);
    setSearchQuery('');
  };

  const openPlaylist = (playlistIdToOpen: string) => {
    setShowSync(false);
    setShowHome(false);
    setShowWrapped(false);
    setActiveFolderPath(null);
    setActivePlaylistId(playlistIdToOpen);
    setAddingTracks(false);
    setSearchQuery('');
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const status = await desktop.getBackupStatus?.() ?? { folder: null, lastSavedAt: null, error: 'Restart mp3fy to finish setting up backups.' };
      if (cancelled) return null;
      setBackupStatus(status);
      if (!status.folder) { setStateReady(true); return null; }
      return desktop.getState();
    })().then((state) => {
      if (!state) return;
      if (cancelled) return;
      appState.current = state;
      playbackCollection.current = state.playback?.collection ?? null;
      setPlaylists(state.playlists);
      setListSorts(state.listSorts ?? {});
      setWrappedState(state.wrapped);
      setStateReady(true);
      const savedFolderPaths = state.selectedFolderPaths.length ? state.selectedFolderPaths : (state.selectedFolderPath ? [state.selectedFolderPath] : []);
      if (savedFolderPaths.length) {
        setFolderPaths(savedFolderPaths);
        setTracks(state.cachedTracks);
        void Promise.all(savedFolderPaths.map(async (folder) => [folder, await desktop.loadFolderArtwork(folder)] as const))
          .then((artwork) => { if (!cancelled) setFolderArtwork(Object.fromEntries(artwork)); })
          .catch(() => undefined);
        void Promise.all(savedFolderPaths.map((folder) => desktop.scanFolder(folder)))
          .then((results) => {
            if (cancelled) return;
            const cached = new Map(state.cachedTracks.map(track => [track.path, track]));
            applyScan({ folderPath: savedFolderPaths[0], tracks: results.flatMap(result => result.tracks).map(track => cached.get(track.path) ?? track) }, false, savedFolderPaths);
          })
          .catch(() => { if (!cancelled) setError('One or more saved folders are no longer available.'); });
        return;
      }

      const defaultMusicFolder = desktop.defaultMusicFolder;
      if (defaultMusicFolder) {
        void desktop.scanFolder(defaultMusicFolder)
          .then((result) => { if (!cancelled) applyScan(result, false, [defaultMusicFolder]); })
          .catch(() => { if (!cancelled) setError(`The default Windows music folder is unavailable: ${defaultMusicFolder}`); });
        return;
      }

      const legacyFolderPath = window.localStorage.getItem('mp3fy.desktop.folderPath');
      if (legacyFolderPath) {
        void desktop.scanFolder(legacyFolderPath).then((result) => { if (!cancelled) applyScan(result); }).catch(() => undefined);
      }
    }).catch(() => { if (!cancelled) { setError('Could not load saved library or Wrapped history. Your saved files have been preserved.'); setStateReady(true); } });
    return () => { cancelled = true; };
  }, [backupRevision]);

  useEffect(() => {
    // Refresh artwork/tags without replacing the audio source or its position.
    setCurrentTrack((current) => current ? tracks.find((track) => track.path === current.path) ?? current : null);
  }, [tracks]);

  const currentTrackPath = currentTrack?.path;
  useEffect(() => {
    setLyrics(null);
    setShowLyrics(false);
    setCurrentTime(0);
    if (!currentTrackPath) {
      setDuration(0);
      setIsPlaying(false);
      setPendingRestoreTime(null);
      wrappedSession.current = null;
      return;
    }
    if (wrappedSession.current?.path !== currentTrackPath) {
      wrappedSession.current = { path: currentTrackPath, seconds: 0, lastAudioTime: 0, countedPlay: false };
    }
  }, [currentTrackPath]);

  useEffect(() => {
    if (!stateReady || restoredPlayback.current || !tracks.length) return;
    const saved = appState.current.playback;
    if (!saved) {
      restoredPlayback.current = true;
      return;
    }
    const track = tracks.find((candidate) => candidate.path === saved.path);
    if (!track) return;
    restoredPlayback.current = true;
    const restoredQueuePaths = saved.queuePaths.filter((trackPath) => tracks.some((candidate) => candidate.path === trackPath));
    const nextQueuePaths = restoredQueuePaths.includes(saved.path) ? restoredQueuePaths : [saved.path];
    const nextQueueIndex = Math.max(0, nextQueuePaths.indexOf(saved.path));
    setQueuePaths(nextQueuePaths);
    setQueueSourcePaths((saved.sourcePaths ?? saved.queuePaths).filter(trackPath => tracks.some(track => track.path === trackPath)));
    setQueueIndex(nextQueueIndex);
    setMode(saved.mode);
    setRepeatMode(saved.repeatMode);
    shuffleHistory.current = saved.queuePaths;
    setCurrentTrack(track);
    setPendingRestoreTime(saved.currentTime);
  }, [stateReady, tracks]);

  useEffect(() => window.mp3fyDesktop.onGlobalPlaybackShortcut((action) => {
    if (action === 'toggle') togglePlayback();
    if (action === 'next') playNext();
    if (action === 'previous') playPrevious();
  }));

  const handleLoadedMetadata = () => {
    if (pendingRestoreTime === null || !audioRef.current) return;
    const audio = audioRef.current;
    const restoreTime = Number.isFinite(audio.duration) ? Math.min(pendingRestoreTime, audio.duration) : pendingRestoreTime;
    audio.currentTime = restoreTime;
    setCurrentTime(restoreTime);
    if (wrappedSession.current) wrappedSession.current.lastAudioTime = restoreTime;
    setPendingRestoreTime(null);
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    setCurrentTime(audio.currentTime);
    const session = wrappedSession.current;
    if (!session || session.path !== currentTrack.path) return;
    const delta = audio.currentTime - session.lastAudioTime;
    session.lastAudioTime = audio.currentTime;
    if (audio.paused || delta <= 0 || delta > 2) return;
    const countedPlay = !session.countedPlay && session.seconds + delta >= 30;
    session.seconds += delta;
    if (countedPlay) session.countedPlay = true;
    if (desktop.recordListening) {
      const previous = appState.current.wrapped;
      const canonical = songId(currentTrack.path.replace(/\\/g, '/').split('/').pop()!);
      const track = !previous.trackTotals[currentTrack.path] && previous.trackTotals[canonical] ? { ...currentTrack, path: canonical } : currentTrack;
      const next = recordListening(previous, track, delta, localDayKey(), countedPlay, playbackCollection.current);
      appState.current = { ...appState.current, wrapped: next }; setWrappedState(next);
      void desktop.recordListening({ track: withoutArtwork(currentTrack), seconds: delta, day: localDayKey(), countedPlay, source: playbackCollection.current }).catch(() => setError('Listening history could not be saved.'));
    } else {
      const nextWrappedState = recordListening(wrappedState, currentTrack, delta, localDayKey(), countedPlay, playbackCollection.current);
      setWrappedState(nextWrappedState); persistState({ wrapped: nextWrappedState });
    }
    if (Date.now() - lastPositionSave.current < 1000) return;
    lastPositionSave.current = Date.now();
    savePlayback(currentTrack, audio.currentTime);
  };

  useEffect(() => desktop.onWrappedChanged?.(state => { appState.current = { ...appState.current, wrapped: state }; setWrappedState(state); }), [desktop]);
  useEffect(() => desktop.onBackupStatus?.(setBackupStatus), [desktop]);
  const chooseBackupFolder = async () => {
    setBackupBusy(true);
    setBackupMessage('');
    try {
      const status = await desktop.chooseBackupFolder?.();
      if (!status) return;
      const wasConfigured = Boolean(backupStatus?.folder);
      setBackupStatus(status);
      if (!wasConfigured) setBackupRevision(value => value + 1);
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : 'Could not use that backup folder.');
    } finally { setBackupBusy(false); }
  };

  const exportWrapped = async () => {
    setBackupBusy(true);
    setBackupMessage('');
    try {
      const filePath = await desktop.exportWrapped(exportWrappedBackup(wrappedState));
      if (filePath) setBackupMessage(`Backup saved to ${filePath}`);
    } catch (backupError) {
      setBackupMessage(backupError instanceof Error ? backupError.message : 'Could not export Wrapped backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const importWrapped = async () => {
    setBackupBusy(true);
    setBackupMessage('');
    try {
      const selected = await desktop.importWrapped();
      if (!selected) return;
      const result = desktop.applyWrappedImport ? await desktop.applyWrappedImport(selected.contents) : importWrappedHistory(appState.current.wrapped, selected.contents, tracks, folderPaths);
      const nextWrappedState = result.state;
      setWrappedState(nextWrappedState);
      if (desktop.applyWrappedImport) appState.current = { ...appState.current, wrapped: nextWrappedState };
      else persistState({ wrapped: nextWrappedState });
      setBackupMessage(result.report.alreadyImported ? 'This backup has already been imported.' : `Imported backup. ${result.report.matched} songs matched; ${result.report.ambiguous + result.report.unmatched} retained separately.`);
    } catch (backupError) {
      setBackupMessage(backupError instanceof Error ? backupError.message : 'Could not import Wrapped backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextEntry = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      const action = playbackShortcut(event);
      if (!action || (isTextEntry && action !== 'focus-search')) return;
      event.preventDefault();
      if (action === 'toggle') togglePlayback();
      if (action === 'next') playNext();
      if (action === 'previous') playPrevious();
      if (action === 'focus-search') searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  });

  const trackRows = useMemo(() => showHome || showWrapped ? null : filteredTracks.map((track, index) => {
              const inPlaylist = Boolean(activePlaylist?.trackPaths.includes(track.path));
              const rowNumber = trackNumberSortAvailable ? track.trackNumber || '—' : String(index + 1);
              const rowNumberLabel = trackNumberSortAvailable ? (track.trackNumber ? `Album track ${track.trackNumber}` : 'Album track number unavailable') : `Row ${index + 1}`;
              const playCount = playCounts[index] ?? 0;
              return (
                <li className="track-entry" key={track.path}>
                  <button
                    className={currentTrack?.path === track.path ? 'track-row active' : 'track-row'}
                    type="button"
                    onClick={() => playTrack(track)}
                  >
                    <span className="track-leading">
                      {currentTrack?.path === track.path ? <PlayingBars playing={isPlaying} /> : <>
                        <span className="track-number" aria-label={rowNumberLabel}>{rowNumber}</span>
                        <span className="play-hint" aria-hidden="true">▶</span>
                      </>}
                    </span>
                    <TrackArtwork path={track.path} artwork={track.artworkUri} className="track-artwork" />
                    <span className="track-copy">
                      <span>{track.title}</span>
                      <span className="track-secondary" title={track.artist}>{track.artist || 'Unknown artist'}</span>
                    </span>
                    <span className="track-album" title={track.album}>{track.album || '—'}</span>
                    <span className="track-plays" aria-label={`${playCount} ${playCount === 1 ? 'play' : 'plays'}`} title="All-time plays">{playCount.toLocaleString()}</span>
                    <span className="track-duration" aria-label={`Duration ${trackDurationLabel(track.durationSeconds)}`}>{trackDurationLabel(track.durationSeconds)}</span>
                  </button>
                  {activePlaylist && addingTracks ? <button className="icon-button" type="button" onClick={() => updatePlaylistTracks(track.path, !inPlaylist)} aria-label={inPlaylist ? `Remove ${track.title} from playlist` : `Add ${track.title} to playlist`} title={inPlaylist ? 'Added' : 'Add to playlist'}><Icon name={inPlaylist ? 'check' : 'add'} /></button> : null}
                  {activePlaylist && !addingTracks ? <div className="playlist-track-actions"><button className="icon-button" type="button" onClick={() => moveTrackInPlaylist(track.path, -1)} aria-label={`Move ${track.title} up`} title="Move up"><Icon name="arrow-up" /></button><button className="icon-button" type="button" onClick={() => moveTrackInPlaylist(track.path, 1)} aria-label={`Move ${track.title} down`} title="Move down"><Icon name="arrow-down" /></button><button className="icon-button danger" type="button" onClick={() => updatePlaylistTracks(track.path, false)} aria-label={`Remove ${track.title} from playlist`} title="Remove from playlist"><Icon name="close" /></button></div> : null}
                </li>
              );
            }), [showHome, showWrapped, filteredTracks, activePlaylist, addingTracks, currentTrack?.path, isPlaying, trackNumberSortAvailable, playCounts, playTrack, updatePlaylistTracks, moveTrackInPlaylist]);

  if (!backupStatus?.folder) return <main className="backup-setup">
    <div className="backup-setup-brand">mp3fy <span>DESKTOP</span></div>
    <section><p className="eyebrow">BEFORE YOUR FIRST PLAY</p><h1>Keep your listening.<br />Even beyond this app.</h1>
      <p>Choose a permanent folder for your Wrapped backup before adding music or creating playlists.</p>
      <p>mp3fy will keep the same <strong>mp3fy-wrapped.json</strong> file up to date. Save whenever you like; changes are also backed up automatically.</p>
      <button className="control-button primary" type="button" disabled={!backupStatus || backupBusy || !desktop.chooseBackupFolder} onClick={() => void chooseBackupFolder()}>{backupBusy ? 'Saving your backup…' : !backupStatus ? 'Loading…' : 'Choose backup folder'}</button>
      {backupMessage || backupStatus?.error || error ? <p className="error-message" role="alert">{backupMessage || backupStatus?.error || error}</p> : null}
    </section>
  </main>;

  return (
    <main
      className={isDragActive ? 'app-shell drag-active' : 'app-shell'}
      onDragEnter={(event) => { event.preventDefault(); setIsDragActive(true); }}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setIsDragActive(false); }}
      onDrop={(event) => { void handleDrop(event); }}
    >
      {backupStatus.error ? <p className="backup-failure" role="alert">{backupStatus.error}</p> : null}
      {isDragActive ? <div className="drop-overlay">DROP MUSIC FOLDER TO OPEN</div> : null}
      <aside className="desktop-sidebar">
        <div className="sidebar-brand"><span className="sidebar-mark">mp3fy</span><span className="sidebar-edition">DESKTOP</span></div>
        <p className="sidebar-label">LIBRARY</p>
        <nav className="playlist-nav" aria-label="Library and playlists">
          <button className={showHome ? 'nav-item active' : 'nav-item'} type="button" onClick={openHome}><Icon name="home" size={15} /><span>HOME</span></button>
          {playlists.map((playlist) => (
            <button className={!showHome && !showWrapped && !showSync && activePlaylist?.id === playlist.id ? 'nav-item active' : 'nav-item'} key={playlist.id} type="button" onClick={() => openPlaylist(playlist.id)}>
              <Icon name="music" size={15} /><span>{playlist.name}</span>
            </button>
          ))}
          <button className={showWrapped ? 'nav-item active' : 'nav-item'} type="button" onClick={() => { setShowSync(false); setShowHome(false); setShowWrapped(true); setActivePlaylistId(null); setActiveFolderPath(null); setAddingTracks(false); }}><Icon name="timer" size={15} /><span>WRAPPED</span></button>
          <button className={showSync ? 'nav-item active' : 'nav-item'} type="button" onClick={() => { setShowSync(true); setShowHome(false); setShowWrapped(false); setActivePlaylistId(null); setActiveFolderPath(null); }}><Icon name="repeat" size={15} /><span>SYNC</span></button>
        </nav>
        <div className="sidebar-actions">
          <button className="icon-action" type="button" onClick={createPlaylist} aria-label="Create playlist" title="Create playlist"><Icon name="music" /><Icon name="add" /><span>Playlist</span></button>
          <button className="icon-action" type="button" onClick={() => void chooseFolder()} disabled={isLoading} aria-label="Add folder" title="Add folder"><Icon name="folder" /><Icon name="add" /><span>{isLoading ? 'Scanning…' : 'Folder'}</span></button>
          <button className="icon-action" type="button" onClick={() => void chooseParentFolder()} disabled={isLoading} aria-label="Add folders from parent" title="Choose a parent folder; add each music subfolder separately"><Icon name="folder" /><Icon name="add" /><span>Add subfolders</span></button>
        </div>
        <p className="sidebar-label sidebar-folders-label">FOLDERS</p>
        <div className="sidebar-folder-list">
          {folderPaths.map((folder) => <button className={!showHome && activeFolderPath === folder ? 'sidebar-folder active' : 'sidebar-folder'} type="button" key={folder} onClick={() => openFolder(folder)} onContextMenu={(event) => { event.preventDefault(); removeFolder(folder); }}><Icon name="folder" size={15} /><span>{folderDisplayName(folder)}</span></button>)}
          {!folderPaths.length ? <span className="sidebar-empty">No folders added</span> : null}
        </div>
      </aside>

      <div className="desktop-workspace">
        <header className="app-header">
          <div className="page-heading">
            {pageArtwork ? <img className="page-artwork" src={pageArtwork} alt="" /> : null}
            <h1>{pageTitle}</h1>
          </div>
          <div className="page-header-actions">
            {!showHome && !showWrapped ? <input ref={searchInputRef} className="search-input" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search library" aria-label="Search library" /> : null}
            {showHome ? <div className="workspace-status">{tracks.length} TRACKS <span>·</span> {folderPaths.length} FOLDERS</div> : !showWrapped ? <div className="workspace-status">{visibleTracks.length} TRACKS</div> : null}
          </div>
        </header>

        <div className={showQueue || showLyrics ? 'workspace-layout with-context' : 'workspace-layout'}>
          <section className="content-view">
          {showSync ? <CloudSyncPanel /> : showHome ? (
        <section className="home-panel">
          <p className="section-heading">YOUR PLAYLISTS</p>
          {playlists.length ? <div className="playlist-home-list">{playlists.map((playlist) => <button className="playlist-home-row" type="button" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><span className="playlist-home-art">{playlist.imageUri ? <img src={playlist.imageUri} alt="" /> : '♫'}</span><span><strong>{playlist.name}</strong><small>{playlist.trackPaths.length} SONGS</small></span></button>)}</div> : <p className="home-empty">No playlists yet. Use the <span className="inline-icon">♫+</span> action to create one.</p>}
          <p className="section-heading folders-heading">FOLDERS</p>
          {folderPaths.length ? <div className="folder-card-grid">{folderPaths.map((folder) => <button className="folder-card" type="button" key={folder} onClick={() => openFolder(folder)} onContextMenu={(event) => { event.preventDefault(); removeFolder(folder); }}><span className="folder-card-art">{folderArtwork[folder] ? <img src={folderArtwork[folder] as string} alt="" loading="lazy" decoding="async" /> : 'DIR'}</span><strong>{folderDisplayName(folder)}</strong><small>{tracks.filter((track) => isTrackInFolder(track.path, folder)).length} TRACKS</small></button>)}</div> : <p className="home-empty">Add a folder containing MP3 files to begin.</p>}
        </section>
      ) : showWrapped ? (
        <section className="wrapped-panel">
          <p className="eyebrow">MP3FY WRAPPED</p>
          <h2 className="wrapped-page-title">Your music, in numbers.</h2>
          <div className="wrapped-period-tabs">{(['all', 'day', 'week', 'month', 'year'] as WrappedPeriod[]).map((period) => <button className={wrappedPeriod === period ? 'wrapped-period active' : 'wrapped-period'} type="button" key={period} onClick={() => setWrappedPeriod(period)}>{period === 'all' ? 'ALL TIME' : period === 'day' ? 'TODAY' : `THIS ${period.toUpperCase()}`}</button>)}</div>
          <div className="wrapped-backup-location"><strong>YOUR LISTENING HISTORY</strong><span title={backupStatus.folder}>{backupStatus.folder}</span><span>{backupStatus.lastSavedAt ? `Last saved ${displayTimestamp(backupStatus.lastSavedAt)}` : 'Your backup is ready'}</span><button type="button" className="control-button" onClick={() => void chooseBackupFolder()} disabled={backupBusy}>Change folder</button></div>
          <div className="wrapped-actions">
            <button className="icon-button" type="button" onClick={() => void exportWrapped()} disabled={backupBusy} aria-label="Save Wrapped backup" title="Save Wrapped backup"><Icon name="download" /><span>SAVE BACKUP</span></button>
            <button className="icon-button" type="button" onClick={() => void importWrapped()} disabled={backupBusy} aria-label="Import Wrapped backup" title="Import Wrapped backup"><Icon name="upload" /></button>
            {backupMessage ? <span className="backup-message" role="status">{backupMessage}</span> : null}
          </div>
          <WrappedDashboard state={wrappedViewState} since={wrappedSince} />
        </section>
      ) : (
      <section className="library-panel">
        {activePlaylist ? (
          <div className="library-toolbar">
            <div className="playlist-actions">
              <button className="icon-button" type="button" onClick={() => setAddingTracks((current) => !current)} aria-label={addingTracks ? 'Finish adding songs' : 'Add songs'} title={addingTracks ? 'Finish adding songs' : 'Add songs'}><Icon name={addingTracks ? 'check' : 'add'} /></button>
              <button className="icon-button" type="button" onClick={renamePlaylist} aria-label="Rename playlist" title="Rename playlist"><Icon name="edit" /></button>
              <button className="icon-button" type="button" onClick={() => void changePlaylistImage()} aria-label="Change playlist artwork" title="Change playlist artwork"><Icon name="image" /></button>
              <button className="icon-button danger" type="button" onClick={deletePlaylist} aria-label="Delete playlist" title="Delete playlist"><Icon name="close" /></button>
            </div>
          </div>
        ) : null}
        {error ? <p className="error-message">{error}</p> : null}
        {!folderPaths.length && !activePlaylist && !isLoading ? <p className="empty-state">Your local library will appear here.</p> : null}
        {activePlaylist && !tracksToRender.length && !addingTracks ? <p className="empty-state">This playlist is empty. Use ADD SONGS to fill it.</p> : null}
        {folderPaths.length && !tracksToRender.length && !activePlaylist && !isLoading ? <p className="empty-state">No MP3 files were found in the selected folders.</p> : null}
        {tracksToRender.length && !filteredTracks.length ? <p className="empty-state">No tracks match this search.</p> : null}
        {filteredTracks.length ? (
          <>
          <div className="track-columns">
            <span className="track-number"><SortHeader field="trackNumber" label="track number" text="#" sort={listSort} disabled={!trackNumberSortAvailable} onSort={() => changeListSort(nextHeaderSort(listSort, 'trackNumber', originalListSort))} /></span>
            <span aria-hidden="true" />
            <SortHeader field="title" label="song title" text="TITLE" sort={listSort} onSort={() => changeListSort(nextHeaderSort(listSort, 'title', originalListSort))} />
            <span className="track-album"><SortHeader field="album" label="album title" text="ALBUM" sort={listSort} onSort={() => changeListSort(nextHeaderSort(listSort, 'album', originalListSort))} /></span>
            <span className="track-plays" title="All-time plays, counted after 30 seconds of listening">PLAYS</span>
            <span className="track-duration" aria-hidden="true">TIME</span>
          </div>
          <ul className="track-list">
            {trackRows}
          </ul>
          </>
        ) : null}
      </section>
      )}

          </section>
          {showQueue || showLyrics ? <aside className="context-rail">
      {showQueue ? (
        <aside className="queue-panel">
          <div className="queue-header">
            <div>
              <p className="now-playing-label">PLAYING QUEUE</p>
              <p className="queue-summary">{queueTracks.length} track{queueTracks.length === 1 ? '' : 's'} · repeat {repeatMode}</p>
            </div>
            <button className="icon-button" type="button" onClick={clearQueue} disabled={!currentTrack} aria-label="Clear queue" title="Clear queue"><Icon name="close" /></button>
          </div>
          {queueTracks.length ? (
            <ul className="queue-list">
              {queueTracks.map((track, index) => (
                <li
                  className={`queue-row${index === queueIndex ? ' current' : ''}${index === draggedQueueIndex ? ' dragging' : ''}${index === queueDropIndex ? ` drop-target${draggedQueueIndex !== null && draggedQueueIndex < index ? ' drop-after' : ''}` : ''}`}
                  draggable={index !== queueIndex}
                  tabIndex={index === queueIndex ? -1 : 0}
                  aria-label={`${index + 1}. ${track.title}${index === queueIndex ? '' : '. Drag to reorder, or use Alt and the arrow keys'}`}
                  aria-keyshortcuts={index === queueIndex ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
                  aria-current={index === queueIndex ? 'true' : undefined}
                  onKeyDown={(event) => { if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); reorderQueue(index, index + (event.key === 'ArrowUp' ? -1 : 1)); } }}
                  onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', track.path); setDraggedQueueIndex(index); }}
                  onDragOver={(event) => { if (draggedQueueIndex !== null && canMoveQueueItem(queuePaths.length, queueIndex, draggedQueueIndex, index)) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; setQueueDropIndex(index); } }}
                  onDragEnd={() => { setDraggedQueueIndex(null); setQueueDropIndex(null); }}
                  onDrop={(event) => { event.preventDefault(); event.stopPropagation(); if (draggedQueueIndex !== null) reorderQueue(draggedQueueIndex, index); setDraggedQueueIndex(null); setQueueDropIndex(null); }}
                  key={`${track.path}-${index}`}
                >
                  <span className="queue-drag-handle" aria-hidden="true">{index !== queueIndex ? <Icon name="grip" size={16} /> : null}</span>
                  <span className="queue-track-title">{index + 1}. {track.title}</span>
                  {index === queueIndex ? <PlayingBars playing={isPlaying} /> : <button className="queue-remove" type="button" draggable={false} onClick={() => removeQueueItem(index)} aria-label={`Remove ${track.title} from queue`} title="Remove from queue"><Icon name="close" size={16} /></button>}
                </li>
              ))}
            </ul>
          ) : <p className="empty-state">Choose a track to build a queue.</p>}
        </aside>
      ) : null}

      {showLyrics ? (
        <aside className="lyrics-panel" ref={lyricsPanelRef}>
          <div className="lyrics-header">
            <div>
              <p className="now-playing-label">LYRICS</p>
              <p className="lyrics-title">{currentTrack?.title || 'Nothing selected'}</p>
            </div>
            <button className="icon-button" type="button" onClick={() => setShowLyrics(false)} aria-label="Close lyrics" title="Close lyrics"><Icon name="close" /></button>
          </div>
          {!lyrics ? <p className="empty-state">Load lyrics from LRCLIB.</p> : null}
          {lyrics?.kind === 'synced' ? <div className="lyrics-lines">{lyrics.lines.map((line, index) => <button className={index === activeLyricIndex ? 'lyrics-line active' : 'lyrics-line'} data-lyric-index={index} type="button" key={`${line.timestampMs}-${index}`} onClick={() => { const nextTime = line.timestampMs / 1000; if (audioRef.current) audioRef.current.currentTime = nextTime; setCurrentTime(nextTime); if (wrappedSession.current) wrappedSession.current.lastAudioTime = nextTime; if (currentTrack) savePlayback(currentTrack, nextTime); }}>{line.text || '♪'}</button>)}</div> : null}
          {lyrics?.kind === 'plain' ? <pre className="plain-lyrics">{lyrics.plainLyrics}</pre> : null}
          {lyrics?.kind === 'instrumental' ? <p className="empty-state">This track is instrumental.</p> : null}
          {lyrics?.kind === 'not-found' ? <p className="empty-state">No lyrics were found for this track.</p> : null}
          {lyrics?.kind === 'error' ? <p className="error-message">{lyrics.message}</p> : null}
        </aside>
      ) : null}
          </aside> : null}
        </div>
      </div>

      <footer className="player-bar">
        <div className="now-playing">
          {currentTrack ? <TrackArtwork path={currentTrack.path} artwork={currentTrack.artworkUri} className="player-artwork" /> : null}
          <div>
            <p className="now-playing-title">{currentTrack?.title || 'Nothing selected'}</p>
            {currentTrack?.artist ? <p className="now-playing-artist">{currentTrack.artist}</p> : null}
          </div>
        </div>
        <div className="player-bar-main">
          <div className="player-controls">
            <button className="control-button icon-control" type="button" onClick={playPrevious} disabled={!visibleTracks.length} aria-label="Previous track" title="Previous track"><Icon name="previous" /></button>
            <button className="control-button primary icon-control" type="button" onClick={togglePlayback} disabled={!currentTrack} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause' : 'Play'}><Icon name={isPlaying ? 'pause' : 'play'} /></button>
            <button className="control-button icon-control" type="button" onClick={playNext} disabled={!visibleTracks.length} aria-label="Next track" title="Next track"><Icon name="next" /></button>
          </div>
          <div className="player-progress">
            <span>{formatTime(currentTrack ? currentTime : 0)}</span>
            <input type="range" min="0" max={currentTrack ? duration || 0 : 0} step="0.1" value={currentTrack ? Math.min(currentTime, duration || currentTime) : 0} style={{ '--playback-progress': `${playbackProgress}%` } as CSSProperties} onChange={(event) => seekTo(Number(event.target.value))} disabled={!currentTrack || !duration} aria-label="Song progress" />
            <span>{formatTime(currentTrack ? duration : 0)}</span>
          </div>
          <audio
            className="audio-engine"
            ref={audioRef}
            src={currentTrack?.uri}
            onLoadedMetadata={handleLoadedMetadata}
            onDurationChange={() => setDuration(currentTrack && Number.isFinite(audioRef.current?.duration) ? audioRef.current?.duration ?? 0 : 0)}
            onTimeUpdate={handleTimeUpdate}
            onPlay={() => setIsPlaying(true)}
            onPause={() => { setIsPlaying(false); if (currentTrack && audioRef.current) savePlayback(currentTrack, audioRef.current.currentTime); }}
            onEnded={playNext}
            onSeeked={() => {
              const nextTime = audioRef.current?.currentTime ?? 0;
              setCurrentTime(nextTime);
              if (wrappedSession.current) wrappedSession.current.lastAudioTime = nextTime;
              if (currentTrack) savePlayback(currentTrack, nextTime);
            }}
            onError={() => setError('This MP3 could not be opened for playback.')}
          />
        </div>
        <div className="player-bar-actions">
          <button className="control-button icon-control playback-order-toggle" type="button" data-playback-order={mode} aria-label={`Playback order: ${playbackModeLabel(mode)}. Switch to ${playbackModeLabel(nextPlaybackMode(mode))}`} title={`${playbackModeLabel(mode)} · Click for ${playbackModeLabel(nextPlaybackMode(mode))}`} onClick={() => changePlaybackMode(nextPlaybackMode(mode))} disabled={!currentTrack}>
            <Icon name={mode === 'shuffle' ? 'shuffle' : mode === 'artist' ? 'artist' : mode === 'title' ? 'text-sort' : mode === 'folder' ? 'folder' : 'list'} />
          </button>
          <button className="control-button icon-control" type="button" data-repeat-mode={repeatMode} onClick={toggleRepeatMode} aria-label={`Repeat ${repeatMode === 'all' ? 'all' : 'one'}`} title={`Repeat ${repeatMode === 'all' ? 'all' : 'one'} · Click for repeat ${repeatMode === 'all' ? 'one' : 'all'}`}><Icon name={repeatMode === 'one' ? 'repeat-one' : 'repeat'} /></button>
          <button className="control-button icon-control" type="button" onClick={() => setShowQueue((current) => !current)} disabled={!currentTrack} aria-label="Open queue" title="Open queue"><Icon name="queue" /></button>
          <button className="control-button" type="button" onClick={() => { if (lyrics) setShowLyrics((current) => !current); else void loadLyrics(); }} disabled={!currentTrack || lyricsBusy}>{lyricsBusy ? 'LYRICS...' : 'LYRICS'}</button>
        </div>
      </footer>
    </main>
  );
}
