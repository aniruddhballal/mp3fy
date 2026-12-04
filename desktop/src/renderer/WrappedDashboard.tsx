import { useMemo, type CSSProperties } from 'react';
import { topWrappedArtists, topWrappedSongs, topWrappedGroups, totalWrappedSeconds, type DesktopWrappedState } from '../wrapped/wrappedState';
import { displayWrappedDate } from './datePresentation';
import { listeningDuration, listeningShare, shareLabel } from './wrappedPresentation';

type Entry = { id: string; name: string; detail?: string; seconds: number; plays?: number };
function Ranking({ title, entries, total, note }: { title: string; entries: Entry[]; total: number; note?: string }) {
  return <section className="wrapped-ranking" aria-label={`Top 5 ${title.toLowerCase()}`}>
    <header><span className="wrapped-kicker">TOP 5</span><h3>{title}</h3>{note ? <p className="wrapped-ranking-note">{note}</p> : null}</header>
    {entries.length ? <ol className="wrapped-ranks">{entries.map((entry, index) => <li key={entry.id} style={{ '--listening-share': `${listeningShare(entry.seconds, total)}%` } as CSSProperties}>
      <span className="wrapped-rank-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <span className="wrapped-rank-copy"><strong title={entry.name}>{entry.name}</strong>{entry.detail ? <small>{entry.detail}</small> : null}<span className="wrapped-share-track" aria-hidden="true"><span /></span></span>
      <span className="wrapped-rank-metric"><strong>{entry.plays === undefined ? listeningDuration(entry.seconds) : `${entry.plays} ${entry.plays === 1 ? 'play' : 'plays'}`}</strong><small>{entry.plays === undefined ? shareLabel(entry.seconds, total) : `${listeningDuration(entry.seconds)} · ${shareLabel(entry.seconds, total)}`}</small></span>
    </li>)}</ol> : <p className="wrapped-ranking-empty">Your first entry awaits. Play music to build this period.</p>}
  </section>;
}

export function WrappedDashboard({ state, since, platform }: { state: DesktopWrappedState; since?: string; platform: string }) {
  const summary = useMemo(() => {
    const songs = topWrappedSongs(state), artists = topWrappedArtists(state);
    const allTracks = Object.values(state.trackTotals).filter(track => track.plays > 0 || track.listeningSeconds > 0);
    const total = totalWrappedSeconds(state);
    const artistCount = new Set(allTracks.map(track => track.artist.trim().toLocaleLowerCase() || 'unknown artist')).size;
    return { songs, artists, total, songCount: allTracks.length, artistCount, plays: allTracks.reduce((sum, track) => sum + track.plays, 0), albums: topWrappedGroups(state.albumTotals), collections: topWrappedGroups(state.collectionTotals), days: Object.entries(state.dailySeconds).filter(([, seconds]) => seconds > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5) };
  }, [state]);
  const winner = summary.artists[0];
  return <>
    <section className="wrapped-hero" aria-label="Listening summary">
      <div className="wrapped-hero-top"><span className="wrapped-kicker">YOUR LISTENING</span>{since ? <span>Since {displayWrappedDate(since, platform)}</span> : null}</div>
      <div className="wrapped-hero-content">
        <div><div className="wrapped-hero-stats"><span><b>{summary.plays.toLocaleString()}</b> plays</span><span><b>{summary.songCount.toLocaleString()}</b> songs</span><span><b>{summary.artistCount.toLocaleString()}</b> artists</span></div><strong className="wrapped-total-duration">{listeningDuration(summary.total)}</strong><span className="wrapped-total-label">TOTAL LISTENING TIME</span></div>
        <div className="wrapped-hero-artist"><span className="wrapped-kicker">TOP ARTIST</span><h3>{winner?.artist ?? 'Your first artist awaits'}</h3><p><strong>{winner ? shareLabel(winner.listeningSeconds, summary.total) : '0%'}</strong><span>{winner ? listeningDuration(winner.listeningSeconds) : 'Start listening'}<small>of your listening time</small></span></p></div>
      </div>
    </section>
    <p className="wrapped-metric-note">Percentages show the share of all listening time in this period. A play counts after 30 seconds.</p>
    <div className="wrapped-ranking-grid">
      <Ranking title="Artists" total={summary.total} entries={summary.artists.map(artist => ({ id: artist.artist, name: artist.artist, seconds: artist.listeningSeconds }))} />
      <Ranking title="Songs" total={summary.total} entries={summary.songs.map(song => ({ id: song.path, name: song.title, detail: song.artist || 'Unknown artist', seconds: song.listeningSeconds, plays: song.plays }))} />
      <Ranking title="Albums" total={summary.total} entries={summary.albums.map(album => ({ id: album.id, name: album.name, seconds: album.listeningSeconds }))} />
      <Ranking title="Playlists / folders" total={summary.total} entries={summary.collections.map(collection => ({ id: collection.id, name: collection.name, detail: collection.kind === 'playlist' ? 'Playlist' : 'Folder', seconds: collection.listeningSeconds }))} />
      <Ranking title="Best days" total={summary.total} entries={summary.days.map(([day, seconds]) => ({ id: day, name: displayWrappedDate(day, platform), seconds }))} />
    </div>
    <p className="wrapped-metric-note">Older folder rankings are inferred from song locations. Historical playlist sources are available only when recorded.</p>
  </>;
}
