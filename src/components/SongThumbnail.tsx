import { memo, useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { loadSongThumbnail } from '../services/songThumbnails';
import type { Track } from '../types/domain';

export const SongThumbnail = memo(function SongThumbnail({ track, cache, size }: { track: Track; cache: Map<string, string | null>; size: number }) {
  const [uri, setUri] = useState<string | null>(() => cache.get(track.uri) ?? null);

  useEffect(() => {
    let mounted = true;
    setUri(cache.get(track.uri) ?? null);
    if (!cache.has(track.uri)) {
      void loadSongThumbnail(track, cache).then((artwork) => { if (mounted) setUri(artwork); });
    }
    return () => { mounted = false; };
  }, [cache, track]);

  return uri
    ? <Image accessibilityLabel={`Artwork for ${track.name}`} source={{ uri }} style={{ height: size, width: size }} />
    : <View style={{ backgroundColor: '#EEEEEE', height: size, width: size }} />;
});
