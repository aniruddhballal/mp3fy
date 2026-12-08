import { useEffect, useState } from 'react';
import type { CloudStatus } from '../cloud/service';
import type { JoinMode } from '../../../shared/cloud-sync/protocol';
import { lastSyncLabel, watchSyncStatus } from '../../../shared/cloud-sync/relativeTime';
export function CloudSyncPanel() {
  const api = window.mp3fyDesktop;
  const [now, setNow] = useState(Date.now);
  const [status, setStatus] = useState<CloudStatus | null>(null),
    [url, setUrl] = useState(''),
    [key, setKey] = useState(''),
    [name, setName] = useState(''),
    [mode, setMode] = useState<JoinMode>('shared'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void api
      .cloudStatus?.()
      .then((value) => {
        setStatus(value);
        setUrl(value.url);
        setName(value.deviceName);
      })
      .catch((error) => setError(String(error)));
  }, []);
  useEffect(() => {
    if (!api.cloudStatus) return;
    const watcher = watchSyncStatus(api.cloudStatus, setStatus, setNow);
    const visibility = () => watcher.setActive(!document.hidden);
    const focus = () => watcher.refresh();
    visibility();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', focus);
      watcher.dispose();
    };
  }, []);
  const run = async (action: () => Promise<CloudStatus>) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await action());
      setNow(Date.now());
      setKey('');
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="cloud-sync-panel">
      <p className="eyebrow">ONE HISTORY. EVERY DEVICE.</p>
      <h2>Your listening, together.</h2>
      <p>
        Optional private sync between your computers and phone. Offline listening and external
        backups keep working.
      </p>
      {!status?.configured ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => api.configureCloud!({ url, key, deviceName: name }));
          }}
        >
          <label>
            Sync server
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://mp3fy-sync.example.workers.dev"
            />
          </label>
          <label>
            Private sync key
            <input
              type="password"
              required
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <label>
            Device name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ubuntu desktop"
            />
          </label>
          <button disabled={busy || !api.configureCloud} type="submit">
            Save connection
          </button>
        </form>
      ) : (
        <>
          <p>
            <strong>{status.deviceName}</strong> · {status.url}
          </p>
          <p>
            {lastSyncLabel(status.lastSyncedAt, now)}
          </p>
          {!status.linked ? (
            <fieldset>
              <legend>Link existing listening history once</legend>
              <label>
                <input
                  type="radio"
                  checked={mode === 'shared'}
                  onChange={() => setMode('shared')}
                />
                My existing history is already included in shared history
              </label>
              <label>
                <input
                  type="radio"
                  checked={mode === 'independent'}
                  onChange={() => setMode('independent')}
                />
                Add this device’s separate history
              </label>
              <label>
                <input
                  type="radio"
                  checked={mode === 'android'}
                  onChange={() => setMode('android')}
                />
                Continue the Android history already imported on Ubuntu
              </label>
            </fieldset>
          ) : null}
          <div className="cloud-sync-actions">
            <button
              disabled={busy}
              onClick={() => void run(() => api.syncCloud!({ mode, seed: false }))}
            >
              {busy ? 'Syncing…' : 'Sync now'}
            </button>
            {!status.linked ? (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      'Create the shared starting point from this device’s complete merged history? Do this once, from Ubuntu.',
                    )
                  )
                    void run(() => api.syncCloud!({ mode: 'shared', seed: true }));
                }}
              >
                Create shared history from this device
              </button>
            ) : null}
            <button disabled={busy} onClick={() => void run(() => api.disconnectCloud!())}>
              Disconnect
            </button>
          </div>
        </>
      )}
      {error || status?.error ? <p role="alert">{error || status?.error}</p> : null}
      <p>
        Once linked, sync runs on startup and periodically while the app is open. No internet? Your
        listening stays local until the next successful sync.
      </p>
    </section>
  );
}
