import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { memo, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, TextInput, View } from 'react-native';
import { fallbackMetadata } from '../services/trackMetadata';
import type { CustomPlaylist, Folder, Track, TrackMetadata } from '../types/domain';
import { AlbumArt, FolderArtwork, MarqueeText, QueueButton, ScreenHeader, WrappedButton } from '../components/AppPrimitives';
import { styles } from '../styles/appStyles';
import { PlayingBars } from '../components/PlayingBars';
import { SongThumbnail } from '../components/SongThumbnail';

export const FoldersScreen = memo(function FoldersScreen({ folders, playlists, tracksCount, hasQueue, isScanning, scanningFolderUris, notice, onAddFolder, onCreatePlaylist, onOpenPlaylist, onOpenFolder, onLongPressFolder, onOpenWrapped, onOpenQueue, onOpenSync }: { folders: { folder: Folder; count: number }[]; playlists: CustomPlaylist[]; tracksCount: number; hasQueue: boolean; isScanning: boolean; scanningFolderUris: ReadonlySet<string>; notice: string; onAddFolder: () => void; onCreatePlaylist: () => void; onOpenPlaylist: (id: string) => void; onOpenFolder: (folder: Folder) => void; onLongPressFolder: (folder: Folder) => void; onOpenWrapped: () => void; onOpenQueue: () => void; onOpenSync: () => void }) {
  return (
    <View style={styles.screen}>
      <ScreenHeader right={<View style={styles.headerActions}><Text style={styles.count}>{folders.length} FOLDERS - {tracksCount} TRACKS</Text><View style={styles.homeHeaderActions}><WrappedButton onPress={onOpenWrapped} /><Pressable accessibilityRole="button" accessibilityLabel="Sync listening history" onPress={onOpenSync} style={styles.headerIconButton}><MaterialCommunityIcons name="cloud-sync-outline" size={22} color="#000000" /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Create playlist" accessibilityHint="Name a new playlist" onPress={onCreatePlaylist} style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}><MaterialCommunityIcons name="music-note-plus" size={22} color="#000000" /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Add folder" accessibilityHint="Choose a folder of MP3 files" onPress={onAddFolder} style={({ pressed }) => [styles.headerIconButton, pressed && styles.pressed]}><MaterialCommunityIcons name="folder-plus-outline" size={22} color="#000000" /></Pressable>{hasQueue ? <QueueButton onPress={onOpenQueue} /> : null}</View></View>} />
      <FlatList data={folders} keyExtractor={({ folder }) => folder.uri} numColumns={2} columnWrapperStyle={styles.folderGridRow} renderItem={({ item }) => <Pressable delayLongPress={450} onLongPress={() => onLongPressFolder(item.folder)} onPress={() => onOpenFolder(item.folder)} style={({ pressed }) => [styles.folderCard, pressed && styles.pressed]}><FolderArtwork grid uri={item.folder.imageUri} />{scanningFolderUris.has(item.folder.uri) ? <ActivityIndicator color="#000000" size="small" style={styles.folderScanIndicator} /> : null}</Pressable>} ListHeaderComponent={<View><Text style={styles.preferenceHeading}>YOUR PLAYLISTS</Text>{playlists.map((playlist) => <Pressable key={playlist.id} onPress={() => onOpenPlaylist(playlist.id)} style={({ pressed }) => [styles.playlistHomeRow, pressed && styles.pressed]}>{playlist.imageUri ? <Image source={{ uri: playlist.imageUri }} style={styles.folderArtwork} /> : <View style={styles.folderArtworkPlaceholder}><Text>♫</Text></View>}<View style={styles.trackCopy}><Text style={styles.trackName}>{playlist.name}</Text><Text style={styles.trackArtist}>{playlist.trackUris.length} SONGS</Text></View></Pressable>)}<Text style={[styles.preferenceHeading, styles.folderSectionHeading]}>FOLDERS</Text>{isScanning && !folders.length ? <ActivityIndicator color="#000000" /> : null}{!folders.length ? <Text style={styles.notice}>{notice}</Text> : null}</View>} contentContainerStyle={styles.folderGrid} initialNumToRender={8} maxToRenderPerBatch={8} removeClippedSubviews windowSize={5} showsVerticalScrollIndicator={false} />
    </View>
  );
});

export const SongsScreen = memo(function SongsScreen({ folder, tracks, currentTrack, currentMetadata, metadataCache, artworkCache, isScanning, playing, onPlayTrack, onOpenQueue }: { folder: Folder; tracks: Track[]; currentTrack: Track | null; currentMetadata: TrackMetadata | null; metadataCache: ReadonlyMap<string, TrackMetadata>; artworkCache: Map<string, string | null>; isScanning: boolean; playing: boolean; onPlayTrack: (track: Track) => void; onOpenQueue: () => void }) {
  const [search, setSearch] = useState('');
  const visibleTracks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tracks.map((track) => ({
      track,
      metadata: track.uri === currentTrack?.uri && currentMetadata
        ? currentMetadata
        : metadataCache.get(track.uri) ?? fallbackMetadata(track),
    })).filter(({ track, metadata }) => !query || `${metadata.title} ${metadata.artist} ${track.name}`.toLowerCase().includes(query))
      .sort((a, b) => a.metadata.title.localeCompare(b.metadata.title) || a.track.name.localeCompare(b.track.name));
  }, [currentMetadata, currentTrack, metadataCache, search, tracks]);
  return (
    <View style={styles.screen}>
      <ScreenHeader right={<View style={styles.headerActions}><Text style={styles.count}>{tracks.length} TRACKS</Text><View style={styles.playerHeaderButtons}>{currentTrack ? <QueueButton onPress={onOpenQueue} /> : null}</View></View>} />
      <View style={styles.folderPageHeading}>
        <View style={styles.pageHeading}><Text numberOfLines={2} style={styles.screenTitle}>{folder.name}</Text></View>
        <TextInput accessibilityLabel="Search songs in folder" cursorColor="#000000" selectionColor="#000000" onChangeText={setSearch} placeholder="Search songs" placeholderTextColor="#666666" style={[styles.search, styles.folderSearch]} value={search} />
        <View style={styles.folderPageArtwork}><FolderArtwork grid uri={folder.imageUri} /></View>
      </View>
      <View style={styles.folderPageRule} />
      {isScanning ? <View style={styles.loading}><ActivityIndicator color="#000000" /><Text style={styles.notice}>Scanning folder.</Text></View> : visibleTracks.length ? <FlatList data={visibleTracks} keyboardShouldPersistTaps="handled" keyExtractor={({ track }) => track.uri} initialNumToRender={16} maxToRenderPerBatch={12} removeClippedSubviews windowSize={7} renderItem={({ item: { track, metadata } }) => {
        const isPlaying = currentTrack?.uri === track.uri;
        return <Pressable onPress={() => onPlayTrack(track)} style={({ pressed }) => [styles.trackRow, isPlaying && styles.activeTrackRow, pressed && styles.pressed]}><View style={styles.trackArtwork}><SongThumbnail track={track} cache={artworkCache} size={38} /></View><View style={styles.trackCopy}>{isPlaying ? <MarqueeText style={styles.trackNameViewport} text={metadata.title} textStyle={styles.trackName} fadeColor="#F2F2F2" fadeTransparentColor="rgba(242,242,242,0)" /> : <Text ellipsizeMode="tail" numberOfLines={1} style={styles.trackName}>{metadata.title}</Text>}{metadata.artist ? <Text ellipsizeMode="tail" numberOfLines={1} style={styles.trackArtist}>{metadata.artist}</Text> : null}</View>{isPlaying ? <PlayingBars playing={playing} compact /> : null}</Pressable>;
      }} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false} /> : <View style={styles.emptyState}><View style={styles.rule} /><Text style={styles.title}>No MP3 files</Text><Text style={styles.description}>This folder does not currently contain any MP3 files.</Text></View>}
    </View>
  );
});

export const MiniPlayer = memo(function MiniPlayer({ track, metadata, artwork, artworkLoading, playing, onOpen, onTogglePlay, onNext }: { track: Track; metadata: TrackMetadata; artwork: string | null; artworkLoading: boolean; playing: boolean; onOpen: () => void; onTogglePlay: () => void; onNext: () => void }) {
  return <View style={styles.miniPlayer}><Pressable onPress={onOpen} style={styles.miniMain}><AlbumArt label={metadata.title} size={52} uri={artwork} loading={artworkLoading} /><View style={styles.miniCopy}><Text style={styles.miniLabel}>NOW PLAYING</Text><MarqueeText style={styles.miniTitleViewport} text={metadata.title} textStyle={styles.miniTitle} /><MarqueeText style={styles.miniArtistViewport} text={metadata.artist || track.folderName} textStyle={styles.miniFolder} /></View></Pressable><Pressable accessibilityRole="button" onPress={onTogglePlay} style={styles.miniButton}><Text style={styles.miniButtonText}>{playing ? '||' : '>'}</Text></Pressable><Pressable accessibilityRole="button" onPress={onNext} style={styles.miniButton}><Text style={styles.miniButtonText}>&gt;|</Text></Pressable></View>;
});


