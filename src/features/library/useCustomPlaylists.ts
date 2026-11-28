import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomPlaylist } from '../../types/domain';
import { isCustomPlaylist } from './customPlaylistModel';

export const CUSTOM_PLAYLISTS_KEY = 'mp3fy.customPlaylists.v1';

function removeOwnedImage(uri: string | null) {
  if (!uri || !uri.startsWith(Paths.document.uri + '/mp3fy-playlist-')) return;
  try {
    const image = new File(uri);
    if (image.exists) image.delete();
  } catch { /* A missing old image does not prevent editing the playlist. */ }
}

export function useCustomPlaylists() {
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>([]);
  const [ready, setReady] = useState(false);
  const write = useRef(Promise.resolve());

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(CUSTOM_PLAYLISTS_KEY).then((stored) => {
      if (!live) return;
      if (stored) {
        const value: unknown = JSON.parse(stored);
        if (Array.isArray(value) && value.every(isCustomPlaylist)) setPlaylists(value);
      }
    }).catch(() => undefined).finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const serialized = JSON.stringify(playlists);
    write.current = write.current.catch(() => undefined).then(() => AsyncStorage.setItem(CUSTOM_PLAYLISTS_KEY, serialized));
  }, [playlists, ready]);

  const create = useCallback((name: string) => {
    const id = `playlist-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setPlaylists((current) => [...current, { id, name: name.trim(), imageUri: null, trackUris: [] }]);
    return id;
  }, []);

  const update = useCallback((id: string, changes: Partial<Pick<CustomPlaylist, 'name' | 'imageUri' | 'trackUris'>>) => {
    setPlaylists((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item));
  }, []);

  const remove = useCallback((id: string) => {
    setPlaylists((current) => {
      removeOwnedImage(current.find((item) => item.id === id)?.imageUri ?? null);
      return current.filter((item) => item.id !== id);
    });
  }, []);

  const pickImage = useCallback(async (id: string) => {
    const selection = await File.pickFileAsync({ mimeTypes: ['image/*'] });
    if (selection.canceled) return;
    const extension = selection.result.name.match(/\.(png|jpe?g|webp)$/i)?.[0] ?? '.jpg';
    const destination = new File(Paths.document, `mp3fy-playlist-${id}-${Date.now()}${extension}`);
    selection.result.copy(destination);
    setPlaylists((current) => current.map((item) => {
      if (item.id !== id) return item;
      removeOwnedImage(item.imageUri);
      return { ...item, imageUri: destination.uri };
    }));
  }, []);

  return { playlists, ready, create, update, remove, pickImage };
}
