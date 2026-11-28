import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, Text, TextInput, View } from 'react-native';
import { ActionButton, ScreenHeader } from '../components/AppPrimitives';
import { fallbackMetadata } from '../services/trackMetadata';
import { styles } from '../styles/appStyles';
import type { CustomPlaylist, Track } from '../types/domain';

type Props = {
  playlist: CustomPlaylist;
  tracks: Track[];
  onRename: (name: string) => void;
  onPickImage: () => void;
  onAdd: (uri: string) => void;
  onRemove: (uri: string) => void;
  onMove: (from: number, to: number) => void;
  onDelete: () => void;
  onPlay: (index: number) => void;
};

export function CustomPlaylistScreen({ playlist, tracks, onRename, onPickImage, onAdd, onRemove, onMove, onDelete, onPlay }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const byUri = useMemo(() => new Map(tracks.map((track) => [track.uri, track])), [tracks]);
  const available = useMemo(() => tracks.filter((track) => !playlist.trackUris.includes(track.uri)
    && `${fallbackMetadata(track).title} ${fallbackMetadata(track).artist} ${track.folderName}`.toLowerCase().includes(search.toLowerCase())), [playlist.trackUris, search, tracks]);

  return <View style={styles.screen}>
    <ScreenHeader />
    <FlatList<string | Track> data={editing ? available : playlist.trackUris} keyExtractor={(item) => typeof item === 'string' ? item : item.uri}
      keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent}
      ListHeaderComponent={<View>
        <View style={styles.playlistHeaderRow}>
          <View style={styles.playlistHeaderLeft}>
            <Pressable accessibilityLabel="Change playlist photo" onPress={onPickImage} style={styles.playlistHero}>
              {playlist.imageUri ? <Image source={{ uri: playlist.imageUri }} style={styles.playlistHeroImage} /> : <Text style={styles.playlistHeroText}>ADD PHOTO</Text>}
            </Pressable>
            <TextInput accessibilityLabel="Playlist name" selectionColor="#000000" cursorColor="#000000" value={name} onChangeText={setName} onBlur={() => { if (name.trim()) onRename(name.trim()); else setName(playlist.name); }} style={styles.playlistNameInput} />
          </View>
          <View style={styles.playlistHeaderRight}>
            <Text style={styles.playlistSongCount}>{playlist.trackUris.length} SONGS</Text>
            <View style={styles.playlistActions}>
              <ActionButton label={editing ? 'DONE' : 'EDIT SONGS'} onPress={() => setEditing(!editing)} secondary />
              {playlist.trackUris.length ? <ActionButton label="PLAY" onPress={() => onPlay(0)} /> : null}
            </View>
          </View>
        </View>
        {editing ? <TextInput accessibilityLabel="Search songs to add" value={search} onChangeText={setSearch} placeholder="Search library songs" style={styles.search} /> : null}
        {editing ? <Text style={styles.preferenceHeading}>ADD FROM LIBRARY</Text> : null}
      </View>}
      renderItem={({ item, index }) => {
        const track = typeof item === 'string' ? byUri.get(item) : item;
        if (!track) return <View style={styles.trackRow}><Text style={styles.trackArtist}>Unavailable song</Text><Pressable onPress={() => onRemove(item as string)}><Text>REMOVE</Text></Pressable></View>;
        const metadata = fallbackMetadata(track);
        return <View style={styles.trackRow}>
          <Pressable style={styles.trackCopy} onPress={() => { if (typeof item === 'string') onPlay(index); else onAdd(track.uri); }}>
            <Text numberOfLines={1} style={styles.trackName}>{metadata.title}</Text>
            <Text numberOfLines={1} style={styles.trackArtist}>{metadata.artist || track.folderName}</Text>
          </Pressable>
          {typeof item === 'string' ? <View style={styles.playlistRowActions}>
            <Pressable accessibilityLabel="Move song up" disabled={index === 0} onPress={() => onMove(index, index - 1)}><Text style={styles.playlistActionText}>↑</Text></Pressable>
            <Pressable accessibilityLabel="Move song down" disabled={index === playlist.trackUris.length - 1} onPress={() => onMove(index, index + 1)}><Text style={styles.playlistActionText}>↓</Text></Pressable>
            <Pressable accessibilityLabel="Remove song from playlist" onPress={() => onRemove(track.uri)}><Text style={styles.playlistActionText}>×</Text></Pressable>
          </View> : <Pressable accessibilityLabel="Add song to playlist" onPress={() => onAdd(track.uri)}><Text style={styles.playlistActionText}>+</Text></Pressable>}
        </View>;
      }}
      ListFooterComponent={!editing ? <View style={styles.playlistFooter}>{confirmDelete ? <><Text style={styles.modalDescription}>Delete this playlist? Your MP3 files stay in their folders.</Text><ActionButton label="CONFIRM DELETE" onPress={onDelete} /><ActionButton label="CANCEL" onPress={() => setConfirmDelete(false)} secondary /></> : <ActionButton label="DELETE PLAYLIST" onPress={() => setConfirmDelete(true)} secondary />}</View> : null}
    />
  </View>;
}
