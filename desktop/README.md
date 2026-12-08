# mp3fy Desktop

The Electron desktop companion uses the Android app's sharp monochrome style. Windows, Ubuntu/Linux, and macOS targets share the same main/preload code and React interface; Android is built separately from the repository root. Ubuntu and Windows x86-64 have been packaged and integration-tested. macOS and other architectures still require their own platform validation. See [Windows release notes](WINDOWS_RELEASE.md) for the desktop history and Windows checks.

## Install dependencies and start

Desktop uses the Android app's black **mp3** wordmark on its white adaptive-icon background. Native Windows ICO, macOS ICNS, and Linux/window PNG assets live in `desktop/assets/`. Windows executable, installer, shortcuts, and cached uninstall icon all use this artwork. When the Android icon changes, regenerate the derived files from the repository root with `powershell -NoProfile -File scripts/generate-desktop-icons.ps1`; branding tests detect stale source or generated assets. This conversion script uses Windows System.Drawing; checked-in results are consumed directly by builds on every platform.

From `desktop/`:

```sh
npm ci
npm start
```

Or, from the repository root:

```sh
npm --prefix desktop ci
npm start
```

The launcher automatically uses Node 22 when the system Node is older than 22.12, without replacing the system installation. Its first runtime download requires internet; npm caches it for later launches. It also removes inherited `ELECTRON_RUN_AS_NODE` so Electron opens a window normally. Build and test commands require a supported Node 22.12+ runtime directly; they do not use the start script's automatic runtime selection.

Use `npm run start:mobile` at the repository root for Android's Expo development server.

## First launch and backup folder

Selecting or accepting a permanent Wrapped backup folder is required before adding music, making playlists, or playing songs. Ubuntu/Linux and macOS keep the explicit folder-selection flow. On Windows, a fresh profile uses `E:\\music\\wrapped data` by default and automatically creates that folder when the drive is available; an existing saved choice is never overridden.

On Windows, the default master music folder is `E:\\music`. If the profile has no saved library folders, mp3fy creates/scans that folder automatically. Existing saved library folders remain untouched, and the normal **Folder** / **Add subfolders** actions still allow additional locations.

The file is always named `mp3fy-wrapped.json`:

- **Save Backup** updates that same file without another name/location dialog.
- History changes schedule an automatic save after 60 seconds; normal window/app exit flushes pending history.
- Wrapped shows the backup folder and last saved time. **Change folder** selects a new destination.
- Writes use a verified temporary file followed by atomic replacement. Failed writes leave the previous backup intact and report an error; mp3fy does not silently choose another folder.

On a fresh installation, selecting a folder containing a valid backup restores its Wrapped history before the library becomes available. An existing destination file is preserved as `mp3fy-wrapped.json.<uuid>.previous.json` before its first replacement. When local history already exists, changing destinations keeps that local history; use **Import Wrapped backup** to combine another history rather than expecting folder selection to merge it.

The external file survives removal of the application or its internal profile, provided the backup folder itself is kept. This backup contains listening history, not MP3 files, selected library folders, or custom playlist definitions. After a fresh installation, music folders must be added again.

## Library and playback

**Folder** adds one folder and recursively scans its MP3s. **Add subfolders** selects a parent and imports each immediate music-containing child as a separate library folder, including music nested below each child. Empty/non-music folders and already-added folders are skipped. Loose MP3s directly in that parent are not imported by this bulk action; use **Folder** for those.

Songs show title/artist, album, all-time qualified play count, and duration. In a folder whose songs all share one known album, **#** shows embedded album track numbers. Mixed-album folders instead show row numbers from 1 through N in the displayed order. Hovering a row replaces its number with Play; the current song shows playing/paused bars.

Folder lists default to title ascending. Click **Title** or **Album** to cycle ascending, descending, and original order. **#** offers the same cycle only when every song shares the same nonempty album tag; track numbers sort numerically. Sort choices are remembered per folder/playlist. Returning a custom playlist to original order preserves its saved manual order.

Selecting a song builds the queue from the displayed list, including the current search filter: selected song first, then songs below it, then earlier songs wrapped to the end. Sorting a view alone does not change an existing queue until a song is selected from that view.

The bottom player's **Playback order** icon cycles through as-listed, filename, title, artist, and shuffle. Its tooltip describes the modes. **As listed** restores the source order captured at playback start. Browsing another folder does not change the current playback source. Repeat-all and repeat-one use distinct icons.

Drag upcoming queue rows by their grip to reorder, or remove them with the cross. The current song stays pinned. Keyboard users can focus a movable row and use Alt+Up/Down within the same side of the current song. Last song, queue, source, and position survive restart; restoration does not autoplay.

Synced lyrics follow playback and support clicking a line to seek. Lyrics are fetched from LRCLIB on demand. Music files are never rewritten or moved by library, playlist, queue, or Wrapped operations.

## Wrapped and Android imports

Wrapped shows total listening duration, play/song/artist counts, the top artist's listening share, and top-five songs, artists, albums, playlists/folders, and best days. Songs rank by qualified plays; artists, albums, collections, and best days rank by listening time. Percentages use all listening time in the selected period, not only the five visible entries.

On all desktop platforms, the **Since** line and **Best days** rankings use **D Month YYYY**, for example **Since 24 October 2026** and **3 December 2026**. Other desktop date displays retain **DD MM YYYY**. Stored calendar keys remain ISO dates, so this presentation change does not alter history, sorting, or sync.

**Since** follows the selected calendar window: today, Monday for this week, the first of this month, or 1 January for this year. It is bounded by the first recorded listening day when history began later in that window. All time uses the actual first recorded day. Thus history beginning on 24 October 2026 keeps that date for 2026 and all time, while December, the current week, and today show their own starts. Empty calendar periods still show their boundary; undated all-time history does not invent a start date.

A play qualifies after 30 seconds of listening. Seeking and paused time do not count as listening time. The day/week/month/year tabs show the current calendar period; all-time includes the retained history. Older period data remains stored for backups and reporting even when no historical-period navigation is shown in the desktop UI.

Android v1 JSON imports preserve the all-time, daily, weekly, monthly, and yearly data available in the backup. Exact/unambiguous local song matches combine with desktop song identities; uncertain matches remain separate rather than being assigned to the wrong file or folder. Album tags and containing library folders can enrich legacy rankings. Historical playlist sources cannot be inferred from a song's folder or current playlist membership.

Original Android snapshots, including unrecognized fields, are retained in SQLite and desktop exports. Reimporting the same snapshot does not count it twice; later cumulative exports from the same phone add only previously unseen counters. Unknown format versions are rejected before saving. Legacy Android backups may have full dated totals but only recent per-song daily detail. That missing daily detail is not invented. A missing month can be recovered from broader aggregates only when the arithmetic reconciles exactly.

## Storage and startup behavior

On Ubuntu, the normal profile is `~/.config/mp3fy/`, or the equivalent location under `XDG_CONFIG_HOME`:

| File | Purpose |
| --- | --- |
| `mp3fy-desktop-state.json` | Library references, cached metadata, playlists, playback, and sort choices |
| `mp3fy-wrapped.db` | Live Wrapped history, imported period aggregates, and original Android snapshots |
| `mp3fy-backup-settings.json` | Remembered external backup folder and last saved time |
| `mp3fy-desktop-state.json.pre-sqlite.json` | Original state preserved by the first SQLite migration, when present |

Other platforms use Electron's per-user application-data directory. Internal state is outside the repository/build directory and survives rebuilding. The external `mp3fy-wrapped.json` is the portable history backup; keep its folder independently of the app and profile.

Startup displays the cached library while metadata refreshes in small batches. Visible tracks load resized artwork up to 384 pixels, rather than loading every original cover at launch. On Linux with the NVIDIA driver loaded, software rendering avoids the reproduced ANGLE/OpenGL GPU crashes. Launching the same profile twice focuses the existing instance.

## Ubuntu packaging and updates

From `desktop/`, with a supported Node runtime and Debian packaging tools:

```sh
sudo apt install fakeroot dpkg
npm ci
npm run typecheck
npm test
npm run make:ubuntu
```

The x86-64 installer is `out/make/deb/x64/mp3fy-desktop_<version>_amd64.deb`; a ZIP is also created under `out/make/zip/linux/x64/`. The package version comes from `desktop/package.json`, independently of Android's `app.json`.

For the current desktop package version, install with:

```sh
sudo apt install ./out/make/deb/x64/mp3fy-desktop_0.1.9_amd64.deb
mp3fy-desktop
```

The `.deb` registers **mp3fy** in the application menu and installs the sandbox helper with its required permissions. A ZIP or `npm start` does not perform that system installation.

Use the Debian installation for Ubuntu application-menu launches. A user-owned unpacked copy can work from a development terminal yet be rejected by GNOME with `The SUID sandbox helper binary was found, but is not configured correctly`. Ubuntu's launch context may require `chrome-sandbox` to be root-owned with mode `4755`; the Debian package supplies those permissions under `/usr/lib/mp3fy-desktop/`. Do not disable sandboxing to bypass this error. Verify the application through GNOME search as well as through terminal tests.

Source changes do not automatically update an installed app. Save a Wrapped backup, close existing mp3fy instances, rebuild with `npm run make:ubuntu`, and install the resulting `.deb`. If rebuilding the same package version, explicitly reinstall it:

```sh
sudo apt install --reinstall ./out/make/deb/x64/mp3fy-desktop_0.1.9_amd64.deb
```

Do not assume an older checked-in installer includes current source changes. During development, renderer edits usually reload automatically; restart `npm start` after main/preload or storage changes so the updated processes are actually running.

For Linux ARM64, build on the target architecture with `npm run make -- --platform=linux --arch=arm64`. This configuration is not a claim of platform validation.

## Other targets and validation

From the repository root, use the short command for the operating system you are building on:

```powershell
# Windows
npm run build:windows
```

```sh
# Ubuntu/Linux
npm run build:ubuntu
```

```sh
# macOS
npm run build:mac
```

Each command installs desktop dependencies when needed, runs typecheck/tests, and invokes the native packaging target. Generated installers remain under `desktop/out/make/` and are intentionally not committed at the repository root.

On Windows, run the versioned `mp3fy-<version> Setup.exe` under `desktop/out/make/squirrel.windows/x64/` to install for the current user. Squirrel creates Start menu and desktop shortcuts and updates an existing installation in place. Installation lifecycle events exit before opening the library or initializing backups. The app's Windows profile is `%APPDATA%/mp3fy/`; keep your selected external backup folder independently of the installation.

To run integration tests against the Windows production package in PowerShell:

```powershell
$env:MP3FY_TEST_APP = (Resolve-Path desktop/out/mp3fy-win32-x64/mp3fy.exe).Path
npm --prefix desktop run test:e2e
Remove-Item Env:MP3FY_TEST_APP
```

```sh
npm run typecheck
npm test
npm run package
npm run make
```

`package` creates an unpacked application; `make` creates the host platform's installers: Squirrel on Windows, Debian/ZIP on Linux, and DMG/ZIP on macOS. Build from committed source. For a release, also follow the root [agent/release instructions](../AGENTS.md) and the checks described in [DESKTOP_APP_PLAN.md](DESKTOP_APP_PLAN.md).

With Node 22.12+ and a graphical session, run:

```sh
npm run test:e2e
```

The integration suite covers cold playback restoration, sorting/queue persistence, artwork loading and scrolling, single-instance behavior, Wrapped metrics and imported period aggregates, required backup setup, repeated saves, and final saves on exit. Tests use isolated temporary profiles and generated MP3 fixtures, not the real user profile. `npm run test:restore` runs only the playback-restoration subset.

To test a production package instead of the development launcher:

```sh
npm run package
MP3FY_TEST_APP="$PWD/out/mp3fy-linux-x64/mp3fy" npm run test:e2e
```

Before declaring a platform release fully tested, also exercise audible playback, folder selection, playlist editing, seeking, lyrics, external backup failure/recovery, and OS media keys. Automated tests alone do not establish hardware/media-key behavior.

## Ubuntu idle locking during music

On GNOME, audio continues while Ubuntu blanks/locks the display using the configured idle policy. The Linux Chromium runtime can also suspend the X11 screensaver for audio-only playback, even when its GNOME inhibitor only requests protection from machine suspend. mp3fy therefore runs a small event-driven GNOME idle helper while audio is audible. It watches Mutter's actual keyboard/mouse idle counter, reads the current session idle timeout, lock-enabled/lock-delay and lockdown settings, and requests GNOME locking (or blanking when locking is disabled) when due. Other applications' intentional idle inhibitors are respected. No global power settings or input events are changed; the audio engine stays running. The helper stops on pause/close and does not run on Windows, macOS, or non-GNOME desktops. Debian packaging includes the `python3-gi` dependency.

## Optional private sync

The **SYNC** navigation item connects Wrapped history to the optional Cloudflare Worker + D1 backend in [cloud-sync](../cloud-sync/README.md). Save its HTTPS URL, a private application key, and a device name once. Initial linking is explicit; automatic checks begin only after a successful first sync. Linux requires a working OS keyring, and the app refuses Electron's plaintext fallback storage.

Use **Create shared history from this device** only on the desktop containing the complete combined history. Follow the linked first-device instructions before adding the phone or another desktop. Local SQLite and the required external backup continue to work independently of network availability. Private backend deployment, Ubuntu initialization, and an unchanged repeated sync have been verified. Android 1.7.8 has also been verified against the private backend and Ubuntu, including repeated sync, backup read-back, and a cold launch.
