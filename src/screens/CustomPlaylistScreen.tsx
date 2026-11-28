import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, Text, TextInput, View } from 'react-native';
import { ActionButton, ScreenHeader } from '../components/AppPrimitives';
import { DraggableSongList } from '../components/DraggableSongList';
import { SongThumbnail } from '../components/SongThumbnail';
import { fallbackMetadata } from '../services/trackMetadata';
import { styles } from '../styles/appStyles';
import type { CustomPlaylist, Track } from '../types/domain';

type Props = {
  playlist: CustomPlaylist;
  tracks: Track[];
  artworkCache: Map<string, string | null>;
  onRename: (name: string) => void;
  onPickImage: () => void;
  onAdd: (uri: string) => void;
  onRemove: (uri: string) => void;
  onMove: (from: number, to: number) => void;
  onDelete: () => void;
  onPlay: (index: number) => void;
};

export function CustomPlaylistScreen({ playlist, tracks, artworkCache, onRename, onPickImage, onAdd, onRemove, onMove, onDelete, onPlay }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const byUri = useMemo(() => new Map(tracks.map((track) => [track.uri, track])), [tracks]);
  const available = useMemo(() => tracks.filter((track) => !playlist.trackUris.includes(track.uri)
    && `${fallbackMetadata(track).title} ${fallbackMetadata(track).artist} ${track.folderName}`.toLowerCase().includes(search.toLowerCase())), [playlist.trackUris, search, tracks]);
  const selectedRows = useMemo(() => playlist.trackUris.map((uri) => {
    const track = byUri.get(uri);
    const metadata = track ? fallbackMetadata(track) : null;
    return { uri, title: metadata?.title ?? 'Unavailable song', artist: metadata?.artist || track?.folderName || '' };
  }), [byUri, playlist.trackUris]);

  const header = <View>
    <View style={styles.playlistHeaderRow}>
      <View style={styles.playlistHeaderLeft}>
        <Pressable accessibilityLabel="Change playlist photo" onPress={onPickImage} style={styles.playlistHero}>
          {playlist.imageUri ? <Image source={{ uri: playlist.imageUri }} style={styles.playlistHeroImage} /> : <Text style={styles.playlistHeroText}>ADD PHOTO</Text>}
        </Pressable>
      </View>
      <View style={styles.playlistHeaderRight}>
        <TextInput accessibilityLabel="Playlist name" selectionColor="#000000" cursorColor="#000000" value={name} onChangeText={setName} onBlur={() => { if (name.trim()) onRename(name.trim()); else setName(playlist.name); }} style={styles.playlistNameInput} />
        <View style={styles.playlistActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={editing ? 'Done adding songs' : 'Add songs to playlist'} accessibilityState={{ selected: editing }} onPress={() => setEditing(!editing)} style={({ pressed }) => [styles.playlistIconButton, pressed && styles.pressed]}><MaterialCommunityIcons name={editing ? 'check' : 'plus'} size={25} color="#000000" /></Pressable>
          {playlist.trackUris.length ? <Pressable accessibilityRole="button" accessibilityLabel="Play playlist" onPress={() => onPlay(0)} style={({ pressed }) => [styles.playlistIconButton, styles.playlistPlayButton, pressed && styles.pressed]}><MaterialCommunityIcons name="play" size={25} color="#FFFFFF" /></Pressable> : null}
        </View>
        <Text style={styles.playlistSongCount}>{playlist.trackUris.length} SONGS</Text>
      </View>
    </View>
    <View style={styles.playlistTitleRule} />
    {editing ? <TextInput accessibilityLabel="Search songs to add" cursorColor="#000000" selectionColor="#000000" value={search} onChangeText={setSearch} placeholder="Search library songs" style={styles.search} /> : null}
    {editing ? <Text style={styles.preferenceHeading}>ADD FROM LIBRARY</Text> : null}
  </View>;

  const footer = <View style={styles.playlistFooter}>{confirmDelete ? <><Text style={styles.modalDescription}>Delete this playlist? Your MP3 files stay in their folders.</Text><ActionButton label="CONFIRM DELETE" onPress={onDelete} /><ActionButton label="CANCEL" onPress={() => setConfirmDelete(false)} secondary /></> : <ActionButton label="DELETE PLAYLIST" onPress={() => setConfirmDelete(true)} secondary />}</View>;

  return <View style={styles.screen}>
    <ScreenHeader />
    {editing ? <FlatList data={available} keyExtractor={(track) => track.uri} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent} ListHeaderComponent={header} renderItem={({ item: track }) => { const metadata = fallbackMetadata(track); return <View style={styles.trackRow}><View style={styles.trackArtwork}><SongThumbnail track={track} cache={artworkCache} size={38} /></View><Pressable style={styles.trackCopy} onPress={() => onAdd(track.uri)}><Text numberOfLines={1} style={styles.trackName}>{metadata.title}</Text><Text numberOfLines={1} style={styles.trackArtist}>{metadata.artist || track.folderName}</Text></Pressable><Pressable accessibilityLabel="Add song to playlist" onPress={() => onAdd(track.uri)}><Text style={styles.playlistActionText}>+</Text></Pressable></View>; }} />
      : <DraggableSongList rows={selectedRows} onMove={onMove} onRemove={onRemove} onPressRow={(index) => { if (byUri.has(playlist.trackUris[index])) onPlay(index); }} renderLeading={(row) => { const track = byUri.get(row.uri); return track ? <SongThumbnail track={track} cache={artworkCache} size={44} /> : <View style={styles.missingSongArtwork} />; }} removeFrom="playlist" dragHint="Drag to move this song in the playlist" header={header} footer={footer} empty={<Text style={styles.helperText}>No songs yet. Tap Edit Songs to add some.</Text>} style={styles.playlistSongList} contentContainerStyle={styles.listContent} />}
  </View>;
}
