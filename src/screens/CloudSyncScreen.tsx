import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenHeader } from '../components/AppPrimitives';
import {
  cloudStatus,
  configureCloud,
  disconnectCloud,
  syncCloud,
  type CloudStatus,
} from '../features/sync/cloudSync';
import { lastSyncLabel, watchSyncStatus } from '../../shared/cloud-sync/relativeTime';
import type { JoinMode } from '../../shared/cloud-sync/protocol';

export function CloudSyncScreen({
  onBack,
  beforeSync,
}: {
  onBack: () => void;
  beforeSync: () => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now);
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [url, setUrl] = useState(''),
    [key, setKey] = useState(''),
    [name, setName] = useState('Android phone');
  const [mode, setMode] = useState<JoinMode>('android'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void cloudStatus()
      .then((next) => {
        setStatus(next);
        setUrl(next.url);
        if (next.deviceName) setName(next.deviceName);
      })
      .catch((cause) => setError(String(cause)));
  }, []);
  useEffect(() => {
    const watcher = watchSyncStatus(cloudStatus, setStatus, setNow);
    watcher.setActive(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', state => watcher.setActive(state === 'active'));
    return () => { subscription.remove(); watcher.dispose(); };
  }, []);
  const run = async (action: () => Promise<CloudStatus>) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await action());
      setNow(Date.now());
      setKey('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  const button = (label: string, action: () => void, secondary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={action}
      style={[s.button, secondary && s.secondary, busy && s.disabled]}
    >
      <Text style={[s.buttonText, secondary && s.secondaryText]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={s.screen}>
      <ScreenHeader right={button('BACK', onBack, true)} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={s.eyebrow}>ONE HISTORY. EVERY DEVICE.</Text>
        <Text style={s.title}>Sync.</Text>
        <Text style={s.copy}>
          Your listening, together. Private sync keeps your phone and computers up to date. Offline
          listening and your backup folder keep working.
        </Text>
        {!status ? (
          <ActivityIndicator color="#000" />
        ) : !status.configured ? (
          <>
            <Text style={s.label}>SYNC SERVER</Text>
            <TextInput
              accessibilityLabel="Sync server"
              style={s.input}
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://mp3fy-sync.example.workers.dev"
            />
            <Text style={s.label}>PRIVATE SYNC KEY</Text>
            <TextInput
              accessibilityLabel="Private sync key"
              style={s.input}
              value={key}
              onChangeText={setKey}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={s.label}>DEVICE NAME</Text>
            <TextInput
              accessibilityLabel="Device name"
              style={s.input}
              value={name}
              onChangeText={setName}
            />
            {button('SAVE CONNECTION', () => {
              void run(() => configureCloud(url.trim(), key.trim(), name));
            })}
          </>
        ) : (
          <>
            <Text style={s.label}>{status.deviceName}</Text>
            <Text selectable style={s.copy}>
              {status.url}
            </Text>
            <Text style={s.copy}>{lastSyncLabel(status.lastSyncedAt, now)}</Text>
            {!status.linked ? (
              <View style={s.choices}>
                <Text style={s.label}>LINK EXISTING HISTORY ONCE</Text>
                {(
                  [
                    ['android', 'Continue the Android history already imported on Ubuntu'],
                    ['shared', 'My existing history is already included in shared history'],
                    ['independent', 'Add this device’s separate history'],
                  ] as const
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: mode === value }}
                    disabled={busy}
                    onPress={() => setMode(value)}
                    style={s.choice}
                  >
                    <Text style={s.copy}>
                      {mode === value ? '●' : '○'} {label}
                    </Text>
                  </Pressable>
                ))}
                <Text style={s.copy}>
                  Initialize shared history from Ubuntu before linking this phone.
                </Text>
              </View>
            ) : null}
            {button(busy ? 'SYNCING…' : 'SYNC NOW', () => {
              void run(() => syncCloud(mode, beforeSync));
            })}
            {button(
              'DISCONNECT',
              () => {
                void run(disconnectCloud);
              },
              true,
            )}
          </>
        )}
        {error || status?.error ? (
          <Text accessibilityRole="alert" style={s.error}>
            {error || status?.error}
          </Text>
        ) : null}
        <Text style={s.copy}>
          Once linked, sync runs when the app opens or returns to the foreground and periodically
          while it is open. If a request fails, your local history stays safe.
        </Text>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 24, gap: 16, paddingBottom: 40 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2, color: '#000' },
  title: { fontSize: 52, fontWeight: '900', color: '#000', letterSpacing: -2 },
  copy: { color: '#333', fontSize: 14, lineHeight: 22 },
  label: { color: '#000', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  input: { borderWidth: 1, borderColor: '#000', padding: 12, color: '#000', fontSize: 14 },
  button: {
    backgroundColor: '#000',
    paddingHorizontal: 18,
    paddingVertical: 13,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  secondary: { borderWidth: 1, borderColor: '#000', backgroundColor: '#fff' },
  secondaryText: { color: '#000' },
  disabled: { opacity: 0.5 },
  choices: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#ccc',
    paddingVertical: 20,
    gap: 12,
  },
  choice: { paddingVertical: 8 },
  error: { color: '#000', backgroundColor: '#eee', padding: 16, lineHeight: 22 },
});
