import { useEffect, useRef, useState } from 'react';
import { PromiseCache } from '../library/taskPool';
const cache = new PromiseCache<string | null>(96);

export function TrackArtwork({ path, className, artwork }: { path: string; className: string; artwork?: string | null }) {
  const holder = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ path: string; uri: string | null } | null>(null);
  const uri = artwork || (loaded?.path === path ? loaded.uri : null);
  useEffect(() => {
    if (artwork || !window.mp3fyDesktop.loadTrackArtwork) return;
    let cancelled = false;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void cache.get(path, () => window.mp3fyDesktop.loadTrackArtwork!(path)).then(uri => {
        if (!cancelled) setLoaded({ path, uri });
      }).catch(() => undefined);
    }, { rootMargin: '100px' });
    if (holder.current) observer.observe(holder.current);
    return () => { cancelled = true; observer.disconnect(); };
  }, [path, artwork]);
  return <span ref={holder} className={className + (uri ? '' : ' placeholder')} style={{ display: 'inline-block', flexShrink: 0 }}>{uri ? <img src={uri} alt="" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}</span>;
}
