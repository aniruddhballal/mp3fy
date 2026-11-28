import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { memo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_VERSION } from '../config/appVersion';
import { PlayingBars } from '../components/PlayingBars';
import { DraggableSongList, type DraggableSongRow } from '../components/DraggableSongList';

export type QueueRow = DraggableSongRow;

export const QueueScreen = memo(function QueueScreen({ current, upcoming, playing, onBack, onMove, onRemove, onClear }: { current: QueueRow; upcoming: QueueRow[]; playing: boolean; onBack: () => void; onMove: (from: number, to: number) => void; onRemove: (uri: string) => void; onClear: () => void }) {
  const [confirmClear, setConfirmClear] = useState(false);

  return <View style={styles.screen}>
    <View style={styles.header}><View><Text style={styles.wordmark}>mp3fy</Text><Text style={styles.headerSubtitle}>{APP_VERSION}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close queue" onPress={onBack} style={styles.headerButton}><MaterialCommunityIcons name="close" size={23} color="#000000" /></Pressable></View>
    <View style={styles.currentCard}><PlayingBars playing={playing} /><View style={styles.currentCopy}><Text style={styles.eyebrow}>CURRENT SONG</Text><Text numberOfLines={1} style={styles.currentTitle}>{current.title}</Text>{current.artist ? <Text numberOfLines={1} style={styles.artist}>{current.artist}</Text> : null}</View></View>
    <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>UP NEXT</Text><Text style={styles.sectionCount}>{upcoming.length} {upcoming.length === 1 ? 'song' : 'songs'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Clear queue" accessibilityState={{ disabled: upcoming.length === 0 }} disabled={upcoming.length === 0} onPress={() => setConfirmClear(true)}><Text style={[styles.clearText, upcoming.length === 0 && styles.disabledText]}>CLEAR QUEUE</Text></Pressable></View>
    <DraggableSongList rows={upcoming} onMove={onMove} onRemove={onRemove} removeFrom="queue" dragHint="Drag to move this song in the queue" resetKey={current.uri} empty={<View style={styles.emptyQueue}><Text style={styles.emptyTitle}>Queue is clear</Text><Text style={styles.emptyDetail}>The current song will repeat.</Text></View>} />
    <Modal visible={confirmClear} transparent animationType="fade" onRequestClose={() => setConfirmClear(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={styles.modalTitle}>Clear the queue?</Text><Text style={styles.modalDescription}>Only the current song will remain, and repeat one will turn on.</Text><Pressable accessibilityRole="button" onPress={() => { setConfirmClear(false); onClear(); }} style={styles.confirmButton}><Text style={styles.confirmText}>CLEAR QUEUE</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setConfirmClear(false)} style={styles.cancelButton}><Text style={styles.cancelText}>CANCEL</Text></Pressable></View></View></Modal>
  </View>;
});

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFFFFF', flex: 1 },
  header: { alignItems: 'flex-end', borderBottomColor: '#000000', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12, paddingTop: 10 },
  wordmark: { color: '#000000', fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  headerSubtitle: { color: '#000000', fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginTop: 4 },
  headerButton: { alignItems: 'center', borderColor: '#000000', borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },
  currentCard: { alignItems: 'center', backgroundColor: '#F2F2F2', borderBottomColor: '#000000', borderBottomWidth: 1, flexDirection: 'row', minHeight: 92, paddingHorizontal: 12, paddingVertical: 14 },
  currentCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: '#555555', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  currentTitle: { color: '#000000', fontSize: 16, fontWeight: '700', marginTop: 4 },
  artist: { color: '#666666', fontSize: 12, marginTop: 4 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 20 },
  sectionTitle: { color: '#000000', fontSize: 18, fontWeight: '700' },
  sectionCount: { color: '#666666', fontSize: 11, marginTop: 3 },
  clearText: { color: '#000000', fontSize: 10, fontWeight: '700', letterSpacing: 0.6, textDecorationLine: 'underline' },
  disabledText: { color: '#AAAAAA' },
  emptyQueue: { alignItems: 'center', paddingTop: 42 },
  emptyTitle: { color: '#000000', fontSize: 18, fontWeight: '700' },
  emptyDetail: { color: '#666666', fontSize: 12, marginTop: 7 },
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.55)', flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  modalCard: { backgroundColor: '#FFFFFF', padding: 22, width: '100%' },
  modalTitle: { color: '#000000', fontSize: 20, fontWeight: '700' },
  modalDescription: { color: '#444444', fontSize: 13, lineHeight: 19, marginBottom: 20, marginTop: 10 },
  confirmButton: { alignItems: 'center', backgroundColor: '#000000', paddingVertical: 15 },
  confirmText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  cancelButton: { alignItems: 'center', borderColor: '#000000', borderWidth: 1, marginTop: 9, paddingVertical: 14 },
  cancelText: { color: '#000000', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
});
