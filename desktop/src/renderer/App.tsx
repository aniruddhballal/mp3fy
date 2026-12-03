import { useEffect, useRef, useState } from 'react';
import type { DesktopTrack, FolderScanResult } from '../library/types';

const SAVED_PLAYBACK_KEY = 'mp3fy.desktop.playback';

type SavedPlayback = {
  path: string;
  currentTime: number;
};

function readSavedPlayback(): SavedPlayback | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(SAVED_PLAYBACK_KEY) ?? 'null');
    if (!value || typeof value !== 'object' || typeof (value as SavedPlayback).path !== 'string') return null;
    return {
      path: (value as SavedPlayback).path,
      currentTime: typeof (value as SavedPlayback).currentTime === 'number' ? Math.max(0, (value as SavedPlayback).currentTime) : 0,
    };
  } catch {
    return null;
  }
}

export function App() {
  const desktop = window.mp3fyDesktop;
  const audioRef = useRef<HTMLAudioElement>(null);
  const scanGeneration = useRef(0);
  const restoredPlayback = useRef(false);
  const savedPlayback = useRef(readSavedPlayback());
  const lastPositionSave = useRef(0);
  const [folderPath, setFolderPath] = useState('');
  const [tracks, setTracks] = useState<DesktopTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<DesktopTrack | null>(null);
  const [pendingRestoreTime, setPendingRestoreTime] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const savePlayback = (track: DesktopTrack | null, currentTime: number) => {
    if (!track) {
      window.localStorage.removeItem(SAVED_PLAYBACK_KEY);
      return;
    }
    window.localStorage.setItem(SAVED_PLAYBACK_KEY, JSON.stringify({ path: track.path, currentTime: Math.max(0, Math.floor(currentTime)) }));
  };

  const applyScan = (result: FolderScanResult) => {
    const generation = scanGeneration.current + 1;
    scanGeneration.current = generation;
    setFolderPath(result.folderPath);
    setTracks(result.tracks);
    setCurrentTrack(null);
    setIsPlaying(false);
    window.localStorage.setItem('mp3fy.desktop.folderPath', result.folderPath);

    void Promise.all(result.tracks.map((track) => desktop.loadTrackDetails(track.path)))
      .then((detailedTracks) => {
        if (generation !== scanGeneration.current) return;
        setTracks(detailedTracks);
        setCurrentTrack((previous) => previous
          ? detailedTracks.find((track) => track.path === previous.path) ?? previous
          : previous);
      })
      .catch(() => undefined);
  };

  const chooseFolder = async () => {
    setIsLoading(true);
    setError('');
    try {
      const result = await desktop.chooseFolder();
      if (result) applyScan(result);
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : 'Could not scan that folder.');
    } finally {
      setIsLoading(false);
    }
  };

  const playTrack = (track: DesktopTrack) => {
    audioRef.current?.pause();
    setPendingRestoreTime(null);
    setCurrentTrack(track);
    savePlayback(track, 0);
    window.setTimeout(() => void audioRef.current?.play().catch(() => undefined), 0);
  };

  const playNext = () => {
    if (!tracks.length) return;
    const currentIndex = currentTrack ? tracks.findIndex((track) => track.path === currentTrack.path) : -1;
    playTrack(tracks[(currentIndex + 1) % tracks.length]);
  };

  const playPrevious = () => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      if (currentTrack) savePlayback(currentTrack, 0);
      return;
    }
    if (!tracks.length) return;
    const currentIndex = currentTrack ? tracks.findIndex((track) => track.path === currentTrack.path) : 0;
    playTrack(tracks[(currentIndex - 1 + tracks.length) % tracks.length]);
  };

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  };

  useEffect(() => {
    const savedFolderPath = window.localStorage.getItem('mp3fy.desktop.folderPath');
    if (!savedFolderPath) {
      restoredPlayback.current = true;
      return;
    }

    setIsLoading(true);
    void desktop.scanFolder(savedFolderPath)
      .then(applyScan)
      .catch(() => {
        window.localStorage.removeItem('mp3fy.desktop.folderPath');
        restoredPlayback.current = true;
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (restoredPlayback.current || !tracks.length) return;
    const saved = savedPlayback.current;
    if (!saved) {
      restoredPlayback.current = true;
      return;
    }
    const track = tracks.find((candidate) => candidate.path === saved.path);
    if (!track) return;
    restoredPlayback.current = true;
    setCurrentTrack(track);
    setPendingRestoreTime(saved.currentTime);
  }, [tracks]);

  const handleLoadedMetadata = () => {
    if (pendingRestoreTime === null || !audioRef.current) return;
    audioRef.current.currentTime = pendingRestoreTime;
    setPendingRestoreTime(null);
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (Date.now() - lastPositionSave.current < 1000) return;
    lastPositionSave.current = Date.now();
    savePlayback(currentTrack, audio.currentTime);
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">DESKTOP EDITION</p>
          <h1>mp3fy</h1>
        </div>
        <button type="button" onClick={() => void chooseFolder()} disabled={isLoading}>
          {isLoading ? 'SCANNING...' : 'CHOOSE FOLDER'}
        </button>
      </header>

      <section className="library-panel">
        <p className="folder-label">{folderPath || 'Choose a folder containing MP3 files to begin.'}</p>
        {error ? <p className="error-message">{error}</p> : null}
        {!folderPath && !isLoading ? <p className="empty-state">Your local library will appear here.</p> : null}
        {folderPath && !tracks.length && !isLoading ? <p className="empty-state">No MP3 files were found in this folder.</p> : null}
        {tracks.length ? (
          <ul className="track-list">
            {tracks.map((track) => (
              <li key={track.path}>
                <button
                  className={currentTrack?.path === track.path ? 'track-row active' : 'track-row'}
                  type="button"
                  onClick={() => playTrack(track)}
                >
                  {track.artworkUri ? <img className="track-artwork" src={track.artworkUri} alt="" /> : <span className="track-artwork placeholder" />}
                  <span className="track-copy">
                    <span>{track.title}</span>
                    <span className="track-secondary">{[track.artist, track.album].filter(Boolean).join(' • ') || 'Unknown artist'}</span>
                  </span>
                  <span className="play-hint">PLAY</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <footer className="player-bar">
        <div className="now-playing">
          {currentTrack?.artworkUri ? <img className="player-artwork" src={currentTrack.artworkUri} alt="" /> : null}
          <div>
            <p className="now-playing-label">NOW PLAYING</p>
            <p className="now-playing-title">{currentTrack?.title || 'Nothing selected'}</p>
            {currentTrack?.artist ? <p className="now-playing-artist">{currentTrack.artist}</p> : null}
          </div>
        </div>
        <div className="player-controls">
          <button className="control-button" type="button" onClick={playPrevious} disabled={!tracks.length}>PREV</button>
          <button className="control-button primary" type="button" onClick={togglePlayback} disabled={!currentTrack}>{isPlaying ? 'PAUSE' : 'PLAY'}</button>
          <button className="control-button" type="button" onClick={playNext} disabled={!tracks.length}>NEXT</button>
          <audio
            ref={audioRef}
            controls
            src={currentTrack?.uri}
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onPlay={() => setIsPlaying(true)}
            onPause={() => { setIsPlaying(false); if (currentTrack && audioRef.current) savePlayback(currentTrack, audioRef.current.currentTime); }}
            onEnded={playNext}
          />
        </div>
      </footer>
    </main>
  );
}
