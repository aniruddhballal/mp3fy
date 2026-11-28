import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getAvailablePeriods, getWrappedSummary, localDay, weekStart, type WrappedPeriod, type WrappedRank, type WrappedSummary } from '../features/wrapped/wrappedStore';
import { APP_VERSION } from '../config/appVersion';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { getLastVerifiedWrappedBackup } from '../features/wrapped/wrappedBackup';
import { fallbackMetadata, loadEmbeddedTrackDetails, materializeArtwork } from '../services/trackMetadata';
import type { Track } from '../types/domain';

const TABS: { key: WrappedPeriod; label: string }[] = [
  { key: 'day', label: 'DAY' },
  { key: 'week', label: 'WEEK' },
  { key: 'month', label: 'MONTH' },
  { key: 'year', label: 'YEAR' },
  { key: 'all', label: 'ALL TIME' },
];

function durationLabel(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function periodLabel(period: WrappedPeriod, key: string): string {
  if (period === 'all') return 'ALL OF YOUR LISTENING';
  if (period === 'year') return key;
  if (period === 'month') {
    const [year, month] = key.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase();
  }
  const [year, month, day] = key.split('-').map(Number);
  const start = new Date(year, month - 1, day);
  if (period === 'day') return start.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
  const end = new Date(year, month - 1, day + 6);
  return `${start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`.toUpperCase();
}

function RankedList({ title, entries, metric }: { title: string; entries: WrappedRank[]; metric: 'plays' | 'time' }) {
  return (
    <View style={styles.rankingSection}>
      <Text style={styles.sectionEyebrow}>TOP 5</Text>
      <Text style={styles.sectionTitle}>{title}</Text>
      {entries.length ? entries.map((entry, index) => (
        <View key={`${entry.name}:${entry.artist}:${index}`} style={styles.rankRow}>
          <Text style={styles.rankNumber}>{String(index + 1).padStart(2, '0')}</Text>
          <View style={styles.rankCopy}>
            <Text style={styles.rankName} numberOfLines={1}>{entry.name}</Text>
            {metric === 'plays' ? <Text style={styles.rankSubline} numberOfLines={1}>{entry.artist}</Text> : null}
          </View>
          <Text style={styles.rankMetric}>{metric === 'plays' ? `${entry.plays} ${entry.plays === 1 ? 'play' : 'plays'}` : durationLabel(entry.listenedMs)}</Text>
        </View>
      )) : <Text style={styles.emptyRanking}>No plays in this period yet.</Text>}
    </View>
  );
}

export function WrappedScreen({ revision, tracks, onBack, onSaveBackup }: {
  revision: number;
  tracks: Track[];
  onBack: () => void;
  onSaveBackup: () => Promise<string>;
}) {
  const [period, setPeriod] = useState<WrappedPeriod>('year');
  const [today, setToday] = useState(() => localDay(new Date()));
  const [availableKeys, setAvailableKeys] = useState<string[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [songArtwork, setSongArtwork] = useState<string | null>(null);
  const [artistArtwork, setArtistArtwork] = useState<string | null>(null);
  const [summary, setSummary] = useState<WrappedSummary | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [savingBackup, setSavingBackup] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [backupFailed, setBackupFailed] = useState(false);
  const backupRequest = useRef(0);
  const currentKey = period === 'day' ? today
    : period === 'week' ? weekStart(today)
      : period === 'month' ? today.slice(0, 7)
        : period === 'year' ? today.slice(0, 4) : '*';
  const key = selectedKey ?? currentKey;
  const selectedIndex = availableKeys.indexOf(key);

  useEffect(() => {
    let live = true;
    void getLastVerifiedWrappedBackup().then((timestamp) => {
      if (live && backupRequest.current === 0 && timestamp) setBackupMessage(new Date(timestamp).toLocaleString());
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setToday(localDay(new Date())), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let live = true;
    if (period === 'all') return;
    getAvailablePeriods(period).then((keys) => {
      if (live) setAvailableKeys(keys);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [period, revision, retry, today]);

  useEffect(() => {
    let live = true;
    setSongArtwork(null);
    setArtistArtwork(null);
    if (!summary || loadedKey !== `${period}:${key}`) return;
    const load = async (fileName: string | null) => {
      if (!fileName) return null;
      const track = tracks.find((item) => item.name.normalize('NFC').toLowerCase() === fileName.normalize('NFC').toLowerCase());
      if (!track) return null;
      const details = await loadEmbeddedTrackDetails(track.uri, fallbackMetadata(track));
      return details.artwork ? materializeArtwork(details.artwork, track.uri) : null;
    };
    void load(summary.topSongByTime?.fileName ?? null).then((uri) => { if (live) setSongArtwork(uri); }).catch(() => undefined);
    void load(summary.topArtistSongFileName).then((uri) => { if (live) setArtistArtwork(uri); }).catch(() => undefined);
    return () => { live = false; };
  }, [summary, loadedKey, period, key, tracks]);

  useEffect(() => {
    let live = true;
    const requestedKey = `${period}:${key}`;
    setError(false);
    getWrappedSummary(period, key).then((data) => {
      if (live) {
        setSummary(data);
        setLoadedKey(requestedKey);
        setError(false);
      }
    }).catch(() => {
      if (live) setError(true);
    });
    return () => { live = false; };
  }, [key, period, retry, revision]);

  const heroLabel = useMemo(() => period === 'year' ? 'YOUR YEAR IN SOUND' : period === 'all' ? 'EVERY MOMENT COUNTS' : 'YOUR LISTENING', [period]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View><Text style={styles.wordmark}>mp3fy</Text><Text style={styles.brandSubline}>{APP_VERSION}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to music" onPress={onBack} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}><Text style={styles.backText}>BACK</Text></Pressable>
      </View>

      <Text style={styles.pageTitle}>Your music, in numbers.</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {TABS.map((tab) => <Pressable key={tab.key} accessibilityRole="tab" accessibilityState={{ selected: period === tab.key }} onPress={() => { setSelectedKey(null); setAvailableKeys([]); setPeriod(tab.key); }} style={[styles.tab, period === tab.key && styles.activeTab]}><Text style={[styles.tabText, period === tab.key && styles.activeTabText]}>{tab.label}</Text></Pressable>)}
      </ScrollView>

      {period !== 'all' ? <View style={styles.periodNavigation}>
        <Pressable accessibilityRole="button" disabled={selectedIndex < 0 || selectedIndex >= availableKeys.length - 1} onPress={() => setSelectedKey(availableKeys[selectedIndex + 1])} style={[styles.navButton, (selectedIndex < 0 || selectedIndex >= availableKeys.length - 1) && styles.disabled]}><Text style={styles.navText}>‹ PREV</Text></Pressable>
        <Text style={styles.periodText} numberOfLines={1}>{periodLabel(period, key)}</Text>
        <Pressable accessibilityRole="button" disabled={selectedIndex <= 0} onPress={() => setSelectedKey(availableKeys[selectedIndex - 1])} style={[styles.navButton, selectedIndex <= 0 && styles.disabled]}><Text style={styles.navText}>NEXT ›</Text></Pressable>
      </View> : <Text style={styles.allTimeLabel}>{periodLabel(period, key)}</Text>}

      {error ? <View style={styles.messageCard}><Text style={styles.messageTitle}>Could not load your listening history.</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)}><Text style={styles.retryText}>TRY AGAIN</Text></Pressable></View> : !summary || loadedKey !== `${period}:${key}` ? <View style={styles.loading}><ActivityIndicator color="#000000" /><Text style={styles.loadingText}>Loading your Wrapped...</Text></View> : <>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>{heroLabel}</Text>
          <Text style={styles.heroDuration}>{durationLabel(summary.listenedMs)}</Text>
          <Text style={styles.heroCaption}>OF MUSIC LISTENED</Text>
          {period === 'year' ? <Text style={styles.heroNote}>{key === today.slice(0, 4) ? `A living recap of ${key}. It updates as you listen.` : `Your recap of ${key}.`}</Text> : null}
        </View>

        <View style={styles.winners}>
          <View style={styles.winnerCard}><Text style={styles.winnerEyebrow}>TOP ARTIST · SHARE OF LISTENING</Text><Text style={styles.winnerName} numberOfLines={2}>{summary.artists[0]?.name ?? 'Your first artist awaits'}</Text><Text style={styles.winnerMetric}>{summary.artists[0] && summary.listenedMs ? `${Math.round(summary.artists[0].listenedMs / summary.listenedMs * 100)}% · ${durationLabel(summary.artists[0].listenedMs)}` : 'Start listening'}</Text>{artistArtwork ? <Image source={{ uri: artistArtwork }} style={styles.winnerArt} accessibilityLabel={`Artwork from ${summary.artists[0]?.name}`} /> : null}</View>
          <View style={styles.winnerCard}><Text style={styles.winnerEyebrow}>TOP SONG · SHARE OF LISTENING</Text><Text style={styles.winnerName} numberOfLines={2}>{summary.topSongByTime?.name ?? 'Your first song awaits'}</Text><Text style={styles.winnerMetric}>{summary.topSongByTime && summary.listenedMs ? `${Math.round(summary.topSongByTime.listenedMs / summary.listenedMs * 100)}% · ${durationLabel(summary.topSongByTime.listenedMs)}` : 'Start listening'}</Text>{songArtwork ? <Image source={{ uri: songArtwork }} style={styles.winnerArt} accessibilityLabel={`Artwork for ${summary.topSongByTime?.name}`} /> : null}</View>
        </View>

        <View style={styles.insights}><Text style={styles.sectionEyebrow}>YOUR LISTENING</Text><Text style={styles.sectionTitle}>The numbers</Text><Text style={styles.insightText}>{summary.totalPlays} plays · {summary.songCount} songs · {summary.artistCount} artists</Text></View>

        <RankedList title="Artists" entries={summary.artists} metric="time" />
        <RankedList title="Songs" entries={summary.songs} metric="plays" />

        {period === 'year' ? <View style={styles.milestones}>
          <Text style={styles.sectionEyebrow}>THE BIG PICTURE</Text>
          <Text style={styles.sectionTitle}>{key} milestones</Text>
          <View style={styles.milestoneRow}><View><Text style={styles.milestoneLabel}>LONGEST DAY</Text><Text style={styles.milestoneDetail}>{summary.longestDay ? periodLabel('day', summary.longestDay.period) : 'No listening yet'}</Text></View><Text style={styles.milestoneValue}>{summary.longestDay ? durationLabel(summary.longestDay.listenedMs) : '—'}</Text></View>
          <View style={styles.milestoneRow}><View><Text style={styles.milestoneLabel}>BIGGEST MONTH</Text><Text style={styles.milestoneDetail}>{summary.longestMonth ? periodLabel('month', summary.longestMonth.period) : 'No listening yet'}</Text></View><Text style={styles.milestoneValue}>{summary.longestMonth ? durationLabel(summary.longestMonth.listenedMs) : '—'}</Text></View>
        </View> : null}
      </>}

      <View style={styles.backupSection}>
        <View style={styles.backupCopy}>
          <Text numberOfLines={1} style={styles.backupTitle}>YOUR LISTENING HISTORY</Text>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.backupStatus, backupFailed && styles.backupError]}>{backupMessage || '—'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Save Wrapped backup" disabled={savingBackup} onPress={() => {
          backupRequest.current += 1;
          setSavingBackup(true);
          setBackupFailed(false);
          setBackupMessage('');
          void onSaveBackup().then((timestamp) => {
            setBackupMessage(new Date(timestamp).toLocaleString());
          }).catch(() => {
            setBackupFailed(true);
            setBackupMessage('Backup failed');
          }).finally(() => setSavingBackup(false));
        }} style={({ pressed }) => [styles.backupButton, (pressed || savingBackup) && styles.pressed]}>
          {savingBackup ? <ActivityIndicator color="#FFFFFF" size="small" /> : <MaterialCommunityIcons name="content-save-outline" size={20} color="#FFFFFF" />}
          <Text style={styles.backupButtonText}>{savingBackup ? 'SAVING…' : 'SAVE BACKUP'}</Text>
        </Pressable>
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFFFFF', flex: 1 },
  content: { paddingBottom: 32 },
  header: { alignItems: 'flex-end', borderBottomColor: '#000000', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12, paddingTop: 10 },
  wordmark: { color: '#000000', fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  brandSubline: { color: '#000000', fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginTop: 4 },
  backButton: { borderColor: '#000000', borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
  backText: { color: '#000000', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  pressed: { opacity: 0.6 },
  pageTitle: { color: '#000000', fontSize: 27, fontWeight: '700', letterSpacing: -0.8, marginTop: 22 },
  tabs: { gap: 7, paddingTop: 22, paddingBottom: 10 },
  tab: { borderColor: '#000000', borderWidth: 1, paddingHorizontal: 13, paddingVertical: 11 },
  activeTab: { backgroundColor: '#000000' },
  tabText: { color: '#000000', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  activeTabText: { color: '#FFFFFF' },
  periodNavigation: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12, marginTop: 7 },
  navButton: { minWidth: 58, paddingVertical: 7 },
  navText: { color: '#000000', fontSize: 10, fontWeight: '700' },
  disabled: { opacity: 0.28 },
  periodText: { color: '#000000', flex: 1, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textAlign: 'center' },
  allTimeLabel: { color: '#000000', fontSize: 11, fontWeight: '700', letterSpacing: 0.6, marginBottom: 12, marginTop: 15, textAlign: 'center' },
  loading: { alignItems: 'center', justifyContent: 'center', minHeight: 240 },
  loadingText: { color: '#555555', fontSize: 12, marginTop: 12 },
  messageCard: { borderColor: '#000000', borderWidth: 1, padding: 20 },
  messageTitle: { color: '#000000', fontSize: 15, fontWeight: '700' },
  retryText: { color: '#000000', fontSize: 11, fontWeight: '700', marginTop: 15 },
  hero: { backgroundColor: '#000000', minHeight: 220, padding: 23 },
  heroEyebrow: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 1.4 },
  heroDuration: { color: '#FFFFFF', fontSize: 48, fontWeight: '700', letterSpacing: -2, marginTop: 24 },
  heroCaption: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 6 },
  heroNote: { color: '#CCCCCC', fontSize: 11, lineHeight: 16, marginTop: 20 },
  winners: { gap: 10, marginTop: 10 },
  winnerCard: { borderColor: '#000000', borderWidth: 1, minHeight: 126, padding: 18 },
  winnerEyebrow: { color: '#555555', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  winnerName: { color: '#000000', fontSize: 22, fontWeight: '700', lineHeight: 27, marginTop: 10 },
  winnerMetric: { color: '#555555', fontSize: 12, marginTop: 8 },
  winnerArt: { width: '100%', aspectRatio: 1, marginTop: 16, backgroundColor: '#EEEEEE' },
  insights: { marginTop: 30 },
  insightText: { color: '#000000', fontSize: 15, marginTop: 8 },
  rankingSection: { marginTop: 30 },
  sectionEyebrow: { color: '#555555', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  sectionTitle: { color: '#000000', fontSize: 23, fontWeight: '700', marginBottom: 9, marginTop: 4 },
  rankRow: { alignItems: 'center', borderBottomColor: '#DDDDDD', borderBottomWidth: 1, flexDirection: 'row', minHeight: 66, paddingVertical: 10 },
  rankNumber: { color: '#000000', fontSize: 18, fontWeight: '700', width: 39 },
  rankCopy: { flex: 1, minWidth: 0 },
  rankName: { color: '#000000', fontSize: 14, fontWeight: '700' },
  rankSubline: { color: '#666666', fontSize: 11, marginTop: 4 },
  rankMetric: { color: '#000000', fontSize: 11, fontWeight: '700', marginLeft: 8 },
  emptyRanking: { color: '#666666', fontSize: 12, paddingVertical: 22 },
  milestones: { marginTop: 32 },
  milestoneRow: { alignItems: 'center', borderBottomColor: '#DDDDDD', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 67, paddingVertical: 11 },
  milestoneLabel: { color: '#000000', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  milestoneDetail: { color: '#666666', fontSize: 10, marginTop: 4 },
  milestoneValue: { color: '#000000', fontSize: 16, fontWeight: '700', marginLeft: 10 },
  backupSection: { alignItems: 'stretch', borderTopColor: '#000000', borderTopWidth: 1, flexDirection: 'row', gap: 8, marginTop: 36, paddingTop: 20 },
  backupCopy: { flex: 1, justifyContent: 'center', minHeight: 48, minWidth: 0 },
  backupTitle: { color: '#555555', fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  backupButton: { alignItems: 'center', backgroundColor: '#000000', flex: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48, paddingHorizontal: 8 },
  backupButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  backupStatus: { color: '#444444', fontSize: 11, lineHeight: 16, marginTop: 4 },
  backupError: { color: '#9A2424' },
});
