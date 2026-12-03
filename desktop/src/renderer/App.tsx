import { useEffect, useRef, useState } from 'react';
import type { DesktopAppState, DesktopPlaylist, DesktopTrack, FolderScanResult } from '../library/types';
import { filterTracks } from '../library/search';
import { movePlaylistTrack } from '../library/playlistModel';
import { folderDisplayName, isTrackInFolder } from '../library/folderPaths';
import { EMPTY_WRAPPED_STATE, recordListening, topWrappedArtists, topWrappedSongs, totalWrappedSeconds, wrappedPeriodDays, wrappedStateForDays, type DesktopWrappedState, type WrappedPeriod } from '../wrapped/wrappedState';
import { exportWrappedBackup, mergeWrappedState, parseWrappedBackup } from '../wrapped/backup';
import { buildQueue, moveQueueItem, nextPlaybackMode, nextQueueIndex, playbackModeLabel, previousQueueIndex, type PlaybackMode, type RepeatMode } from '../playback/queue';
import { playbackShortcut } from './shortcuts';
import type { LyricsResult } from '../lyrics/lyrics';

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
  const [queueIndex, setQueueIndex] = useState(-1);
  const [mode, setMode] = useState<PlaybackMode>('folder');
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [showQueue, setShowQueue] = useState(false);
  const [draggedQueueIndex, setDraggedQueueIndex] = useState<number | null>(null);
  const [showWrapped, setShowWrapped] = useState(false);
  const [wrappedState, setWrappedState] = useState<DesktopWrappedState>(EMPTY_WRAPPED_STATE);
  const [wrappedPeriod, setWrappedPeriod] = useState<WrappedPeriod>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingRestoreTime, setPendingRestoreTime] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [isDragActive, setIsDragActive] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsBusy, setLyricsBusy] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showPlayer, setShowPlayer] = useState(false);
  const [error, setError] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lyricsPanelRef = useRef<HTMLElement>(null);

  const persistState = (changes: Partial<DesktopAppState>) => {
    const next = { ...appState.current, ...changes };
    appState.current = next;
    void desktop.saveState(next).catch(() => undefined);
  };

  const activePlaylist = playlists.find((playlist) => playlist.id === activePlaylistId) ?? null;
  const visibleTracks = activePlaylist
    ? activePlaylist.trackPaths.map((trackPath) => tracks.find((track) => track.path === trackPath)).filter((track): track is DesktopTrack => Boolean(track))
    : activeFolderPath ? tracks.filter((track) => isTrackInFolder(track.path, activeFolderPath)) : tracks;
  const queueTracks = queuePaths.map((trackPath) => tracks.find((track) => track.path === trackPath)).filter((track): track is DesktopTrack => Boolean(track));
  const tracksToRender = addingTracks && activePlaylist ? tracks : visibleTracks;
  const filteredTracks = filterTracks(tracksToRender, searchQuery);
  const wrappedDays = wrappedPeriod === 'all' ? [] : wrappedPeriodDays(wrappedState, wrappedPeriod, localDayKey());
  const wrappedViewState = wrappedPeriod === 'all' ? wrappedState : wrappedStateForDays(wrappedState, wrappedDays);
  const wrappedTotalSeconds = totalWrappedSeconds(wrappedViewState);
  const wrappedTopTracks = topWrappedSongs(wrappedViewState);
  const wrappedTopArtists = topWrappedArtists(wrappedViewState);
  const activeLyricIndex = lyrics?.kind === 'synced'
    ? lyrics.lines.reduce((active, line, index) => (line.timestampMs <= currentTime * 1000 ? index : active), -1)
    : -1;

  useEffect(() => {
    if (!showLyrics || activeLyricIndex < 0 || !lyricsPanelRef.current) return;
    lyricsPanelRef.current.querySelector<HTMLElement>(`[data-lyric-index="${activeLyricIndex}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeLyricIndex, showLyrics]);

  const persistPlayback = (track: DesktopTrack | null, currentTime: number, nextQueuePaths = queuePaths, nextQueueIndex = queueIndex, nextMode = mode, nextRepeatMode = repeatMode) => {
    persistState({ playback: track ? {
      path: track.path,
      currentTime: Math.max(0, Math.floor(currentTime)),
      queuePaths: nextQueuePaths,
      queueIndex: nextQueueIndex,
      mode: nextMode,
      repeatMode: nextRepeatMode,
    } : null });
  };

  const savePlayback = (track: DesktopTrack | null, currentTime: number) => {
    persistPlayback(track, currentTime);
  };

  const applyScan = (result: FolderScanResult, append = false, explicitFolderPaths?: string[]) => {
    const generation = scanGeneration.current + 1;
    scanGeneration.current = generation;
    const nextFolderPaths = explicitFolderPaths ?? (append ? [...folderPaths, result.folderPath] : [result.folderPath]);
    const uniqueFolderPaths = [...new Set(nextFolderPaths)];
    const nextTracks = [...new Map((append ? [...tracks, ...result.tracks] : result.tracks).map((track) => [track.path, track])).values()];
    setFolderPaths(uniqueFolderPaths);
    setTracks(nextTracks);
    setCurrentTrack(null);
    setIsPlaying(false);
    persistState({ selectedFolderPath: uniqueFolderPaths[0] ?? null, selectedFolderPaths: uniqueFolderPaths, cachedTracks: nextTracks.map(withoutArtwork) });
    void desktop.loadFolderArtwork(result.folderPath)
      .then((artwork) => setFolderArtwork((current) => ({ ...current, [result.folderPath]: artwork })))
      .catch(() => undefined);

    void Promise.all(result.tracks.map((track) => desktop.loadTrackDetails(track.path)))
      .then((detailedTracks) => {
        if (generation !== scanGeneration.current) return;
        const detailsByPath = new Map(detailedTracks.map((track) => [track.path, track]));
        const mergedDetails = nextTracks.map((track) => detailsByPath.get(track.path) ?? track);
        setTracks(mergedDetails);
        persistState({ cachedTracks: mergedDetails.map(withoutArtwork) });
      })
      .catch(() => undefined);
  };

  const chooseFolder = async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await desktop.chooseFolder();
      if (result) {
        applyScan(result, true);
        setShowPlayer(false);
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
      setQueueIndex(-1);
      persistState({ playback: null });
    }
    setFolderPaths(nextFolderPaths);
    setTracks(nextTracks);
    if (activeFolderPath === folderToRemove) {
      setActiveFolderPath(null);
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

  const startTrack = (track: DesktopTrack, nextQueuePaths: string[], nextQueueIndex: number) => {
    audioRef.current?.pause();
    setPendingRestoreTime(null);
    setCurrentTrack(track);
    setShowPlayer(true);
    setDuration(0);
    setQueuePaths(nextQueuePaths);
    setQueueIndex(nextQueueIndex);
    wrappedSession.current = { path: track.path, seconds: 0, lastAudioTime: 0, countedPlay: false };
    persistPlayback(track, 0, nextQueuePaths, nextQueueIndex);
    window.setTimeout(() => void audioRef.current?.play().catch(() => undefined), 0);
  };

  const playTrack = (track: DesktopTrack) => {
    const built = buildQueue(visibleTracks, track, mode, shuffleHistory.current);
    const nextQueuePaths = built.tracks.map((item) => item.path);
    if (mode === 'shuffle') shuffleHistory.current = nextQueuePaths;
    startTrack(track, nextQueuePaths, built.index);
  };

  const playNext = () => {
    if (!queueTracks.length) {
      if (visibleTracks.length) playTrack(visibleTracks[0]);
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

  const changePlaybackMode = () => {
    const nextMode = nextPlaybackMode(mode);
    setMode(nextMode);
    if (!currentTrack) return;
    const built = buildQueue(visibleTracks, currentTrack, nextMode, shuffleHistory.current);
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
    setQueueIndex(nextQueueIndex);
    setRepeatMode(nextRepeatMode);
    if (currentTrack) persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, nextQueueIndex, mode, nextRepeatMode);
  };

  const clearQueue = () => {
    if (!currentTrack || !window.confirm('Clear the upcoming queue? The current song will remain.')) return;
    const nextQueuePaths = [currentTrack.path];
    setQueuePaths(nextQueuePaths);
    setQueueIndex(0);
    setRepeatMode('one');
    persistPlayback(currentTrack, audioRef.current?.currentTime ?? 0, nextQueuePaths, 0, mode, 'one');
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

  const updatePlaylistTracks = (trackPath: string, add: boolean) => {
    if (!activePlaylist) return;
    const nextPaths = add
      ? [...activePlaylist.trackPaths, trackPath]
      : activePlaylist.trackPaths.filter((path) => path !== trackPath);
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, trackPaths: nextPaths } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  };

  const moveTrackInPlaylist = (trackPath: string, offset: -1 | 1) => {
    if (!activePlaylist) return;
    const nextPaths = movePlaylistTrack(activePlaylist.trackPaths, trackPath, offset);
    if (nextPaths.every((path, index) => path === activePlaylist.trackPaths[index])) return;
    const nextPlaylists = playlists.map((playlist) => playlist.id === activePlaylist.id ? { ...playlist, trackPaths: nextPaths } : playlist);
    setPlaylists(nextPlaylists);
    persistState({ playlists: nextPlaylists });
  };

  const openHome = () => {
    setShowPlayer(false);
    setShowHome(true);
    setShowWrapped(false);
    setActivePlaylistId(null);
    setActiveFolderPath(null);
    setAddingTracks(false);
    setSearchQuery('');
  };

  const openFolder = (folderPath: string) => {
    setShowPlayer(false);
    setShowHome(false);
    setShowWrapped(false);
    setActivePlaylistId(null);
    setActiveFolderPath(folderPath);
    setAddingTracks(false);
    setSearchQuery('');
  };

  const openPlaylist = (playlistIdToOpen: string) => {
    setShowPlayer(false);
    setShowHome(false);
    setShowWrapped(false);
    setActiveFolderPath(null);
    setActivePlaylistId(playlistIdToOpen);
    setAddingTracks(false);
    setSearchQuery('');
  };

  useEffect(() => {
    void desktop.getState().then((state) => {
      appState.current = state;
      setPlaylists(state.playlists);
      setWrappedState(state.wrapped);
      setStateReady(true);
      const savedFolderPaths = state.selectedFolderPaths.length ? state.selectedFolderPaths : (state.selectedFolderPath ? [state.selectedFolderPath] : []);
      if (savedFolderPaths.length) {
        setFolderPaths(savedFolderPaths);
        setTracks(state.cachedTracks);
        void Promise.all(savedFolderPaths.map(async (folder) => [folder, await desktop.loadFolderArtwork(folder)] as const))
          .then((artwork) => setFolderArtwork(Object.fromEntries(artwork)))
          .catch(() => undefined);
        void Promise.all(savedFolderPaths.map((folder) => desktop.scanFolder(folder)))
          .then((results) => applyScan({ folderPath: savedFolderPaths[0], tracks: results.flatMap((result) => result.tracks) }, false, savedFolderPaths))
          .catch(() => setError('One or more saved folders are no longer available.'));
        return;
      }

      const legacyFolderPath = window.localStorage.getItem('mp3fy.desktop.folderPath');
      if (legacyFolderPath) {
        void desktop.scanFolder(legacyFolderPath).then(applyScan).catch(() => undefined);
      }
    }).catch(() => setStateReady(true));
  }, []);

  useEffect(() => {
    if (!currentTrack) return;
    setLyrics(null);
    setShowLyrics(false);
    setCurrentTime(0);
    if (wrappedSession.current?.path !== currentTrack.path) {
      wrappedSession.current = { path: currentTrack.path, seconds: 0, lastAudioTime: 0, countedPlay: false };
    }
  }, [currentTrack]);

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
    audioRef.current.currentTime = pendingRestoreTime;
    setCurrentTime(pendingRestoreTime);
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
    const nextWrappedState = recordListening(wrappedState, currentTrack, delta, localDayKey(), countedPlay);
    setWrappedState(nextWrappedState);
    persistState({ wrapped: nextWrappedState });
    if (Date.now() - lastPositionSave.current < 1000) return;
    lastPositionSave.current = Date.now();
    savePlayback(currentTrack, audio.currentTime);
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
      const imported = parseWrappedBackup(selected.contents);
      const nextWrappedState = mergeWrappedState(wrappedState, imported);
      setWrappedState(nextWrappedState);
      persistState({ wrapped: nextWrappedState });
      setBackupMessage(`Imported backup from ${selected.filePath}`);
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

  return (
    <main
      className={isDragActive ? 'app-shell drag-active' : 'app-shell'}
      onDragEnter={(event) => { event.preventDefault(); setIsDragActive(true); }}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setIsDragActive(false); }}
      onDrop={(event) => { void handleDrop(event); }}
    >
      {isDragActive ? <div className="drop-overlay">DROP MUSIC FOLDER TO OPEN</div> : null}
      <header className="app-header">
        <div>
          <p className="eyebrow">DESKTOP EDITION</p>
          <h1>mp3fy</h1>
        </div>
        <div className="header-actions">
          <button type="button" onClick={createPlaylist}>NEW PLAYLIST</button>
          <button type="button" onClick={() => void chooseFolder()} disabled={isLoading}>
            {isLoading ? 'SCANNING...' : 'ADD FOLDER'}
          </button>
        </div>
      </header>

      <nav className="playlist-nav" aria-label="Library and playlists">
        <button className={showHome ? 'nav-item active' : 'nav-item'} type="button" onClick={openHome}>HOME</button>
        {playlists.map((playlist) => (
          <button className={!showHome && !showWrapped && activePlaylist?.id === playlist.id ? 'nav-item active' : 'nav-item'} key={playlist.id} type="button" onClick={() => openPlaylist(playlist.id)}>
            {playlist.name}
          </button>
        ))}
        <button className={showWrapped ? 'nav-item active' : 'nav-item'} type="button" onClick={() => { setShowPlayer(false); setShowHome(false); setShowWrapped(true); setActivePlaylistId(null); setActiveFolderPath(null); setAddingTracks(false); }}>WRAPPED</button>
      </nav>

      {showPlayer && currentTrack ? (
        <section className="player-screen">
          <div className="player-screen-header"><button className="small-button" type="button" onClick={() => setShowPlayer(false)}>BACK</button><span className="now-playing-label">NOW PLAYING</span><button className="small-button" type="button" onClick={() => setShowQueue((current) => !current)}>QUEUE</button></div>
          <div className="player-hero-art">{currentTrack.artworkUri ? <img src={currentTrack.artworkUri} alt="" /> : <span>mp3fy</span>}</div>
          <div className="player-screen-copy"><p className="eyebrow">{activePlaylist?.name || 'LOCAL MUSIC'}</p><h2>{currentTrack.title}</h2>{currentTrack.artist ? <p>{currentTrack.artist}</p> : null}{currentTrack.album ? <small>{currentTrack.album}{currentTrack.trackNumber ? ` · #${currentTrack.trackNumber}` : ''}</small> : null}</div>
          <div className="custom-progress"><input type="range" min="0" max={duration || 0} step="0.1" value={Math.min(currentTime, duration || currentTime)} onChange={(event) => seekTo(Number(event.target.value))} disabled={!duration} aria-label="Song progress" /><div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div></div>
          <div className="player-screen-controls"><button className="control-button" type="button" onClick={changePlaybackMode}>ORDER: {playbackModeLabel(mode)}</button><button className="control-button" type="button" onClick={playPrevious}>PREV</button><button className="control-button primary" type="button" onClick={togglePlayback}>{isPlaying ? 'PAUSE' : 'PLAY'}</button><button className="control-button" type="button" onClick={playNext}>NEXT</button><button className="control-button" type="button" onClick={toggleRepeatMode}>REPEAT: {repeatMode === 'all' ? 'ALL' : 'ONE'}</button><button className="control-button" type="button" onClick={() => { if (lyrics) setShowLyrics((current) => !current); else void loadLyrics(); }} disabled={lyricsBusy}>{lyricsBusy ? 'LYRICS...' : 'LYRICS'}</button></div>
        </section>
      ) : showHome ? (
        <section className="home-panel">
          <div className="home-heading">
            <div>
              <p className="eyebrow">YOUR LIBRARY</p>
              <h2>{folderPaths.length} FOLDERS <span>·</span> {tracks.length} TRACKS</h2>
            </div>
            {currentTrack ? <button className="small-button" type="button" onClick={() => setShowQueue((current) => !current)}>QUEUE ({queueTracks.length})</button> : null}
          </div>
          <p className="section-heading">YOUR PLAYLISTS</p>
          {playlists.length ? <div className="playlist-home-list">{playlists.map((playlist) => <button className="playlist-home-row" type="button" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><span className="playlist-home-art">{playlist.imageUri ? <img src={playlist.imageUri} alt="" /> : '♫'}</span><span><strong>{playlist.name}</strong><small>{playlist.trackPaths.length} SONGS</small></span></button>)}</div> : <p className="home-empty">No playlists yet. Create one from NEW PLAYLIST.</p>}
          <p className="section-heading folders-heading">FOLDERS</p>
          {folderPaths.length ? <div className="folder-card-grid">{folderPaths.map((folder) => <button className="folder-card" type="button" key={folder} onClick={() => openFolder(folder)} onContextMenu={(event) => { event.preventDefault(); removeFolder(folder); }}><span className="folder-card-art">{folderArtwork[folder] ? <img src={folderArtwork[folder] as string} alt="" /> : 'DIR'}</span><strong>{folderDisplayName(folder)}</strong><small>{tracks.filter((track) => isTrackInFolder(track.path, folder)).length} TRACKS · RIGHT-CLICK TO REMOVE</small></button>)}</div> : <p className="home-empty">Add a folder containing MP3 files to begin.</p>}
        </section>
      ) : showWrapped ? (
        <section className="wrapped-panel">
          <p className="eyebrow">MP3FY WRAPPED</p>
          <div className="wrapped-period-tabs">{(['all', 'day', 'week', 'month', 'year'] as WrappedPeriod[]).map((period) => <button className={wrappedPeriod === period ? 'wrapped-period active' : 'wrapped-period'} type="button" key={period} onClick={() => setWrappedPeriod(period)}>{period === 'all' ? 'ALL TIME' : period === 'day' ? 'TODAY' : `THIS ${period.toUpperCase()}`}</button>)}</div>
          <h2>{Math.floor(wrappedTotalSeconds / 60)} minutes listened</h2>
          <p className="wrapped-summary">Listening is counted while a track is audible. A play qualifies after 30 seconds.</p>
          <div className="wrapped-actions">
            <button className="small-button" type="button" onClick={() => void exportWrapped()} disabled={backupBusy}>{backupBusy ? 'WORKING...' : 'EXPORT BACKUP'}</button>
            <button className="small-button" type="button" onClick={() => void importWrapped()} disabled={backupBusy}>IMPORT BACKUP</button>
            {backupMessage ? <span className="backup-message" role="status">{backupMessage}</span> : null}
          </div>
          <div className="wrapped-grid">
            <div className="wrapped-card">
              <p className="now-playing-label">TOP TRACKS</p>
              {wrappedTopTracks.length ? (
                <ol className="wrapped-list">
                  {wrappedTopTracks.map((track) => <li key={track.path}><span>{track.title}<small>{track.artist || 'Unknown artist'}</small></span><strong>{track.plays} plays</strong></li>)}
                </ol>
              ) : <p className="empty-state">Play music to start building Wrapped.</p>}
            </div>
            <div className="wrapped-card">
              <p className="now-playing-label">BEST DAYS</p>
              {Object.entries(wrappedViewState.dailySeconds).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([day, seconds]) => <p className="wrapped-day" key={day}><span>{day}</span><strong>{Math.floor(seconds / 60)} min</strong></p>)}
            </div>
            <div className="wrapped-card">
              <p className="now-playing-label">TOP ARTISTS</p>
              {wrappedTopArtists.length ? wrappedTopArtists.map((artist) => <p className="wrapped-day" key={artist.artist}><span>{artist.artist}</span><strong>{Math.floor(artist.listeningSeconds / 60)} min</strong></p>) : <p className="empty-state">Play music to start ranking artists.</p>}
            </div>
          </div>
        </section>
      ) : (
      <section className="library-panel">
        <div className="library-toolbar">
          {activePlaylist ? <div className="playlist-heading">{activePlaylist.imageUri ? <img src={activePlaylist.imageUri} alt="" /> : <span className="playlist-image-placeholder" />}<p className="folder-label">Playlist: {activePlaylist.name}</p></div> : activeFolderPath ? <div className="playlist-heading">{folderArtwork[activeFolderPath] ? <img src={folderArtwork[activeFolderPath] as string} alt="" /> : <span className="playlist-image-placeholder">DIR</span>}<p className="folder-label">{folderDisplayName(activeFolderPath)}</p></div> : <p className="folder-label">Choose a folder containing MP3 files to begin.</p>}
          <input ref={searchInputRef} className="search-input" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search library" aria-label="Search library" />
          {activePlaylist ? (
            <div className="playlist-actions">
              <button className="small-button" type="button" onClick={() => setAddingTracks((current) => !current)}>{addingTracks ? 'DONE' : 'ADD SONGS'}</button>
              <button className="small-button" type="button" onClick={renamePlaylist}>RENAME</button>
              <button className="small-button" type="button" onClick={() => void changePlaylistImage()}>ARTWORK</button>
              <button className="small-button danger" type="button" onClick={deletePlaylist}>DELETE</button>
            </div>
          ) : null}
        </div>
        <div className="playback-toolbar">
          <button className="small-button" type="button" onClick={changePlaybackMode}>ORDER: {playbackModeLabel(mode)}</button>
          <button className="small-button" type="button" onClick={toggleRepeatMode}>REPEAT: {repeatMode === 'all' ? 'ALL' : 'ONE'}</button>
          <button className="small-button" type="button" onClick={() => setShowQueue((current) => !current)}>QUEUE ({queueTracks.length})</button>
        </div>
        {error ? <p className="error-message">{error}</p> : null}
        {!folderPaths.length && !activePlaylist && !isLoading ? <p className="empty-state">Your local library will appear here.</p> : null}
        {activePlaylist && !tracksToRender.length && !addingTracks ? <p className="empty-state">This playlist is empty. Use ADD SONGS to fill it.</p> : null}
        {folderPaths.length && !tracksToRender.length && !activePlaylist && !isLoading ? <p className="empty-state">No MP3 files were found in the selected folders.</p> : null}
        {tracksToRender.length && !filteredTracks.length ? <p className="empty-state">No tracks match this search.</p> : null}
        {filteredTracks.length ? (
          <ul className="track-list">
            {filteredTracks.map((track) => {
              const inPlaylist = Boolean(activePlaylist?.trackPaths.includes(track.path));
              return (
                <li className="track-entry" key={track.path}>
                  <button
                    className={currentTrack?.path === track.path ? 'track-row active' : 'track-row'}
                    type="button"
                    onClick={() => playTrack(track)}
                  >
                    {track.artworkUri ? <img className="track-artwork" src={track.artworkUri} alt="" /> : <span className="track-artwork placeholder" />}
                    <span className="track-copy">
                      <span>{track.title}</span>
                      <span className="track-secondary">{[track.artist, track.album].filter(Boolean).join(' / ') || 'Unknown artist'}</span>
                    </span>
                    <span className="play-hint">PLAY</span>
                  </button>
                  {activePlaylist && addingTracks ? <button className="playlist-track-action" type="button" onClick={() => updatePlaylistTracks(track.path, !inPlaylist)}>{inPlaylist ? 'ADDED' : 'ADD'}</button> : null}
                  {activePlaylist && !addingTracks ? <div className="playlist-track-actions"><button className="playlist-track-action" type="button" onClick={() => moveTrackInPlaylist(track.path, -1)} aria-label={`Move ${track.title} up`}>UP</button><button className="playlist-track-action" type="button" onClick={() => moveTrackInPlaylist(track.path, 1)} aria-label={`Move ${track.title} down`}>DOWN</button><button className="playlist-track-action remove" type="button" onClick={() => updatePlaylistTracks(track.path, false)}>REMOVE</button></div> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
      )}

      {showQueue ? (
        <aside className="queue-panel">
          <div className="queue-header">
            <div>
              <p className="now-playing-label">PLAYING QUEUE</p>
              <p className="queue-summary">{queueTracks.length} track{queueTracks.length === 1 ? '' : 's'} · repeat {repeatMode}</p>
            </div>
            <button className="small-button" type="button" onClick={clearQueue} disabled={!currentTrack}>CLEAR QUEUE</button>
          </div>
          {queueTracks.length ? (
            <ul className="queue-list">
              {queueTracks.map((track, index) => (
                <li
                  className={index === queueIndex ? 'queue-row current' : 'queue-row'}
                  draggable={index !== queueIndex}
                  onDragStart={() => setDraggedQueueIndex(index)}
                  onDragOver={(event) => { if (index !== queueIndex) event.preventDefault(); }}
                  onDrop={(event) => { event.preventDefault(); if (draggedQueueIndex !== null) reorderQueue(draggedQueueIndex, index); setDraggedQueueIndex(null); }}
                  key={`${track.path}-${index}`}
                >
                  <span>{index + 1}. {track.title}</span>
                  {index === queueIndex ? <span className="queue-current">CURRENT</span> : <span className="queue-actions"><button className="queue-move" type="button" onClick={() => reorderQueue(index, index - 1)} disabled={index - 1 === queueIndex || index === 0}>↑</button><button className="queue-move" type="button" onClick={() => reorderQueue(index, index + 1)} disabled={index + 1 === queueIndex || index === queueTracks.length - 1}>↓</button><button className="queue-remove" type="button" onClick={() => removeQueueItem(index)}>REMOVE</button></span>}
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
            <button className="small-button" type="button" onClick={() => setShowLyrics(false)}>CLOSE</button>
          </div>
          {!lyrics ? <p className="empty-state">Load lyrics from LRCLIB.</p> : null}
          {lyrics?.kind === 'synced' ? <div className="lyrics-lines">{lyrics.lines.map((line, index) => <button className={index === activeLyricIndex ? 'lyrics-line active' : 'lyrics-line'} data-lyric-index={index} type="button" key={`${line.timestampMs}-${index}`} onClick={() => { const nextTime = line.timestampMs / 1000; if (audioRef.current) audioRef.current.currentTime = nextTime; setCurrentTime(nextTime); if (wrappedSession.current) wrappedSession.current.lastAudioTime = nextTime; if (currentTrack) savePlayback(currentTrack, nextTime); }}>{line.text || '♪'}</button>)}</div> : null}
          {lyrics?.kind === 'plain' ? <pre className="plain-lyrics">{lyrics.plainLyrics}</pre> : null}
          {lyrics?.kind === 'instrumental' ? <p className="empty-state">This track is instrumental.</p> : null}
          {lyrics?.kind === 'not-found' ? <p className="empty-state">No lyrics were found for this track.</p> : null}
          {lyrics?.kind === 'error' ? <p className="error-message">{lyrics.message}</p> : null}
        </aside>
      ) : null}

      <footer className={showPlayer ? 'player-bar player-bar-hidden' : 'player-bar'}>
        <div className="now-playing">
          {currentTrack?.artworkUri ? <img className="player-artwork" src={currentTrack.artworkUri} alt="" /> : null}
          <div>
            <p className="now-playing-label">NOW PLAYING</p>
            <p className="now-playing-title">{currentTrack?.title || 'Nothing selected'}</p>
            {currentTrack?.artist ? <p className="now-playing-artist">{currentTrack.artist}</p> : null}
          </div>
        </div>
        <div className="player-controls">
          <button className="control-button" type="button" onClick={playPrevious} disabled={!visibleTracks.length}>PREV</button>
          <button className="control-button primary" type="button" onClick={togglePlayback} disabled={!currentTrack}>{isPlaying ? 'PAUSE' : 'PLAY'}</button>
          <button className="control-button" type="button" onClick={playNext} disabled={!visibleTracks.length}>NEXT</button>
          <button className="control-button" type="button" onClick={() => { if (lyrics) setShowLyrics((current) => !current); else void loadLyrics(); }} disabled={!currentTrack || lyricsBusy}>{lyricsBusy ? 'LYRICS...' : 'LYRICS'}</button>
          <audio
            ref={audioRef}
            controls
            src={currentTrack?.uri}
            onLoadedMetadata={handleLoadedMetadata}
            onDurationChange={() => setDuration(Number.isFinite(audioRef.current?.duration) ? audioRef.current?.duration ?? 0 : 0)}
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
      </footer>
    </main>
  );
}
