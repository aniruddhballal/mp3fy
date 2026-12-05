# Private Wrapped sync

Optional personal sync for Android and desktop. This directory contains a Cloudflare Worker and D1 schema. The app keeps working offline, and its required external Wrapped backup remains separate from cloud sync. Sync transfers listening statistics, not MP3s or playlist definitions.

The integration is implemented and locally tested. A private Worker deployment and Ubuntu initialization have also been verified, including an unchanged repeated sync against the persisted history. Android 1.7.8 (versionCode 86) has also passed physical-device first-link, repeated-sync, external-backup read-back, and automatic-sync checks after a cold launch. It includes the native Expo SecureStore dependency, so older APKs must be updated before phone sync can be used.

## Local checks

Use Node 22.12 or newer:

```sh
npm ci
npm run typecheck
npm test
npm run test:runtime
npx wrangler deploy --dry-run
```

`test:runtime` creates a disposable local D1 database, starts workerd on a local port, verifies sync with synthetic data, and removes its temporary directory. It does not authenticate with Cloudflare or touch the app's real profile.

For interactive local development:

```sh
npm run schema:local
npm run dev
```

Set a disposable `SYNC_ACCESS_KEY` of at least 32 characters in an ignored `.dev.vars` file. Never commit the real key. Local HTTP connections are allowed only for localhost/loopback; deployed connections require HTTPS.

## Deploy to a personal account

Keep the Workers Free plan. No custom domain, R2 bucket, or paid subscription is needed for this architecture. Free service limits still apply; check account usage, especially if other projects are active.

From this directory:

1. Run `npx wrangler login` and approve access in your browser.
2. Run `npx wrangler d1 create mp3fy-wrapped`. Add its returned `database_id` to the `DB` binding in `wrangler.jsonc`. Use a new database; leave unrelated projects alone.
3. Run `npm run schema:remote` to create the tables in that database.
4. Run `npm run deploy`. The Worker denies requests until its private key is configured.
5. Generate a private application key locally, for example `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Keep it somewhere secure; do not paste it into chat or commit it.
6. Run `npx wrangler secret put SYNC_ACCESS_KEY` and paste that key into the private prompt.
7. Enter the deployed HTTPS Worker URL and the application key once in each app's Sync screen. Do not use a Cloudflare account API token as the app key.

Personal account/database bindings can live in ignored `wrangler.local.jsonc`, leaving the shared configuration as a reusable template. When that file exists, target it explicitly for production commands, for example `npm run deploy -- --config wrangler.local.jsonc` and `npm run schema:remote -- --config wrangler.local.jsonc`. Keep it locally for future deployments; it contains resource IDs, not the application key.

The Worker is a single personal history space. Anyone with its application key can read and contribute to that history. Rotate it with the secret command if it is exposed, then update each device's connection. Credentials are kept in Android SecureStore or Electron's OS-backed secure storage; desktop refuses plaintext Linux fallback storage.

If the original key is unavailable on another computer, a deployment of the current Worker can also accept an optional `SYNC_SECONDARY_ACCESS_KEY` secret. Generate a separate random key of at least 32 characters, save it with `wrangler secret put SYNC_SECONDARY_ACCESS_KEY` using the existing deployment configuration, and enter it on the new device. The original `SYNC_ACCESS_KEY` remains valid, so existing devices need no changes. Both keys have the same access to this private history; this is an additional credential, not a separate history or a new baseline. Keep the new key in a password manager. Cloudflare does not display saved secret values again.

## First link

1. Save and verify each device's external backup first.
2. On the Ubuntu device containing the complete, already-merged history, save the connection and choose **Create shared history from this device**. This initializes the shared starting point once.
3. On the original Android phone whose old backup was already imported into Ubuntu, choose **Continue the Android history already imported on Ubuntu**, then **Sync now**. Only changes since that imported phone snapshot are added. This requires the original imported snapshot to remain in Ubuntu's source history.
4. On a fresh device, or a device whose entire existing history is already included, choose **My existing history is already included in shared history**.
5. Choose **Add this device's separate history** only for genuinely separate listening that has never been included. Adding an already-merged backup as separate history would count it again.

First linking is explicit because older backups do not identify which devices contributed every play. There is no reliable way to infer arbitrary overlapping legacy datasets. The Android option specifically handles the known phone snapshot retained during the earlier desktop import.

After linking, sync runs on startup and roughly every minute while the desktop app is open. Android also checks when returning to the foreground and only runs periodic checks while active. **Sync now** is always available. Force-closing an app or losing power cannot guarantee a final network upload; local persistence and external backups protect that listening until the next successful sync. Disconnecting does not delete local or cloud history.

## Everyday use

Windows desktop 0.1.4 has also been linked to the existing private deployment, including its separate local listening contribution. Repeated sync, automatic sync after a cold launch, encrypted connection persistence, and merged external-backup read-back were verified. An optional secondary credential allows this connection without changing the original Ubuntu/Android key. See [Windows verification](../desktop/WINDOWS_RELEASE.md).

Listen normally on either linked device. To see the latest listening immediately on another device, press **Sync now** on the source device, then on the receiving device. On Android, open Sync using the cloud-sync icon in the library header; on desktop, choose **SYNC** in the sidebar. Repeating a successful sync does not add the same plays again. A new play qualifies after 30 seconds of listening.

Keep the selected external backup folders. **Save Backup** writes the local portable JSON; **Sync now** exchanges statistics with the private backend. Neither action transfers MP3s or playlist definitions. A previously linked device remembers its connection after closing and reopening, so normal daily use does not require entering the URL/key or choosing a linking mode again.

## Data and compatibility

- A shared baseline is immutable once initialization completes. Interrupted initialization resumes from its frozen snapshot.
- Each installation has a UUID and cumulative contribution counters. The server takes the maximum for each device/counter, then sums across devices. Repeating or reordering an upload does not multiply plays.
- Clients subtract the last materialized native snapshot, so downloaded listening is not uploaded as new local listening. Applying merged history and its sync marker is atomic. Listening recorded during a request is retained.
- Cached revisions avoid a full download when nothing changed. Incremental reads transfer only updated counters. Uploads use bounded batches within D1's parameter limits.
- Song identities use normalized filenames, matching Android's existing behavior. Renaming a file creates a new identity. Album names and playlist/folder names are normalized for cross-platform grouping; unrelated collections with the same name and kind share a ranking.
- Daily and retained historical rankings are transferred without expiring older dates. Missing dates from old Android backups are not invented. Existing desktop history and raw imported source backups remain locally preserved.
- New Android v1 backups carry an optional `cloudSnapshot` for album/source rankings and opaque legacy song identities. Existing v1 files remain supported. Connection secrets and installation sync markers are excluded from portable exports.
- External backups are not a cloud-device clone. Restoring one creates an unlinked installation. Review the first-link choice before syncing restored history, particularly if it contains listening that was never uploaded. Keep the original backup until the combined totals have been verified.
- The server exposes no history-deletion endpoint. Protocol version checks reject unsupported documents rather than attempting a destructive conversion.

The current API bounds each counter document and an initial seed to 50,000 entries. Exceeding a limit rejects sync without deleting local history; pagination/limits should be revisited for much larger multi-year libraries. D1 daily quotas are also account-wide constraints, not an unlimited-storage guarantee.
