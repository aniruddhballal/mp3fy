import { useEffect, useRef, useState } from 'react';
import type { DesktopTrack, FolderScanResult } from '../library/types';

export function App() {
  const desktop = window.mp3fyDesktop;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [folderPath, setFolderPath] = useState('');
  const [tracks, setTracks] = useState<DesktopTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<DesktopTrack | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const applyScan = (result: FolderScanResult) => {
    setFolderPath(result.folderPath);
    setTracks(result.tracks);
    setCurrentTrack(null);
    window.localStorage.setItem('mp3fy.desktop.folderPath', result.folderPath);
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
    setCurrentTrack(track);
    window.setTimeout(() => void audioRef.current?.play(), 0);
  };

  useEffect(() => {
    const savedFolderPath = window.localStorage.getItem('mp3fy.desktop.folderPath');
    if (!savedFolderPath) return;

    setIsLoading(true);
    void desktop.scanFolder(savedFolderPath)
      .then(applyScan)
      .catch(() => {
        window.localStorage.removeItem('mp3fy.desktop.folderPath');
      })
      .finally(() => setIsLoading(false));
  }, []);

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
                  <span>{track.title}</span>
                  <span className="play-hint">PLAY</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <footer className="player-bar">
        <div>
          <p className="now-playing-label">NOW PLAYING</p>
          <p className="now-playing-title">{currentTrack?.title || 'Nothing selected'}</p>
        </div>
        <audio ref={audioRef} controls src={currentTrack?.uri} />
      </footer>
    </main>
  );
}
