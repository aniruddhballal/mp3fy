# mp3fy

`mp3fy` is a local MP3 player with an Android app and a separate Electron desktop companion targeting Windows, Ubuntu/Linux, and macOS. Both apps play existing music from folders selected by the user. Music files remain read-only; playlists, listening history, playback state, caches, and user-selected backup files are stored separately.

The Android app lives under `src/`; the desktop app lives under `desktop/`. They share the monochrome visual style, but have separate builds, storage, and some different features. Desktop packaging and integration checks have run on Ubuntu and Windows x86-64; macOS remains unvalidated. See [Windows release notes](desktop/WINDOWS_RELEASE.md).

The app will not download music, create MP3 files, or identify songs. It does not modify the user's MP3 files. Ubuntu/Linux and macOS use explicit folder selection; Windows defaults to the configured master folder `E:\\music` and Wrapped folder `E:\\music\\wrapped data` on a fresh profile, without overriding an existing saved choice.

## Desktop quick start

From a fresh clone, install the desktop dependencies and start the app:

```sh
npm --prefix desktop ci
npm start
```

`npm start` works from the repository root or `desktop/`. The launcher automatically uses a cached Node 22 runtime when the system Node is too old; the first download requires internet. Android development uses `npm run start:mobile` instead.

Before using the desktop library, choose a permanent Wrapped backup folder. The app remembers it and updates the same `mp3fy-wrapped.json` through **Save Backup**, automatic saves after 60 seconds of history changes, and normal exit. A fresh installation can restore an existing backup by choosing its folder.

Desktop includes bulk subfolder import, title/album sorting, queues built from the displayed song order, drag-to-reorder upcoming tracks, lyrics, all-time play counts in song rows, and last-song/position restoration without autoplay. Wrapped shows listening duration, percentages, and top-five songs, artists, albums, playlists/folders, and best days. It can merge Android v1 history while preserving older totals and period rankings. Daily song detail absent from an old backup is not invented.

## Build the desktop app locally

The repository does not require checked-in Windows or Ubuntu installers. From a fresh clone, install Node.js 22.12+ and run the short command for the system you are using from the repository root:

```powershell
# Windows
npm run build:windows
```

```bash
# Ubuntu/Linux
npm run build:ubuntu
```

```bash
# macOS
npm run build:mac
```

Each command installs desktop dependencies when needed, runs the desktop typecheck and tests, and creates the native package:

- Windows: Squirrel installer under `desktop/out/make/squirrel.windows/x64/`
- Ubuntu/Linux: Debian package under `desktop/out/make/deb/x64/`
- macOS: DMG and ZIP packages under `desktop/out/make/`

Build on the target operating system. Ubuntu packaging requires `fakeroot` and `dpkg`; macOS packaging requires the normal Xcode/macOS packaging tools. The generated files are ignored build output and are not committed to the repository.

Desktop history now uses SQLite outside the build directory. Rebuilding does not remove it. Installed desktop apps need a rebuilt and reinstalled package to receive source changes; `npm start` runs the checkout. See [the desktop guide](desktop/README.md) for storage, backup/reinstall behavior, platform packaging, and tests.

## Android app

The sections below describe Android unless explicitly marked otherwise. Android release identity comes from `app.json`, independently of the desktop package version.

The current source includes Android folder selection, recursive MP3 discovery, persistent selected folders, custom playlists, search, local playback, seeking, previous/next controls, four playback orders, repeat-all, repeat-one, an editable playing queue, embedded album artwork, ID3 title/artist/album/track metadata, on-demand LRCLIB lyrics with time-synced display, background controls, and loading feedback during folder operations. It restores the last song, playback source, playback position, and queue after reopening, showing the folders home screen with the mini player at the bottom, ready to continue when the user presses Play. A queue stays within the folder or custom playlist from which playback started. mp3fy Wrapped shows listening time and top artists and songs for a day, week, month, year, or all time, including retained historical periods.

The folder list, folder artwork locations, and discovered track list are saved in app storage. On later launches, the saved library appears as soon as it is read; a scan then refreshes it for files added or removed since the last launch. Adding or removing a folder also updates the saved library. The first launch after upgrading from an older build still needs one full scan to create this snapshot.

Songs in a folder are listed alphabetically by title. Each row shows the embedded cover image when available, the title, and the artist, using the same filename fallback and available ID3 metadata as the player. The folder's artwork appears beside its title and search field. The current song has a playing or paused indicator, and returning from the player preserves the folder's scroll position and search. Search matches titles, artists, and filenames. The chosen playback order is independent of the song list's display order. Song covers are cached in app storage so previously seen artwork can appear without rereading its MP3.

## Source layout

Android application code lives under `src/`; `desktop/` contains the separate Electron app, its dependencies, configuration, and tests. The repository root contains Android project configuration, shared documentation/assets, Android host tests under `tests/`, and the checked-in APK. Feature logic is grouped under `src/features`, reusable services under `src/services`, screens under `src/screens`, shared UI under `src/components`, and shared domain types under `src/types`.

## Agent and release workflow

Repository-level instructions for Codex and other coding agents—including versioning, testing, safe ADB installation, separate source/APK commits, and cleanup—are maintained in [`AGENTS.md`](AGENTS.md). Agents should read that file before changing or releasing the app.

## Playback order

Starting a song from a folder selects **A-Z**, which follows MP3 filename order within that folder. For filenames such as `Artist - Song.mp3`, this groups songs by artist and sorts the artists alphabetically. Tap the order control to cycle through **A-Z → a-z → shuffle → as listed → A-Z**. **a-z** sorts by displayed song title, using loaded ID3 titles and filename-derived titles otherwise. **As listed** follows the visible title order in a folder or the saved manual order in a custom playlist. Shuffle randomizes the remaining songs in the current folder or playlist. When at least two other songs are available, returning to shuffle avoids repeating the previous upcoming order, even after switching modes or reopening the app. Restoring an existing playback session preserves its selected mode; previously saved sequential playback is restored as **a-z**.

## Custom playlists

Use the music-note-plus button on the home screen to create a playlist. Give it a name, choose a cover image, and search the library to add songs from any selected folder. Open the playlist to rename it, change its cover, add or remove songs, drag songs into the desired order, or play it. Folder-based playlists remain tied to the selected folders; editing a custom playlist does not move or change any MP3 file.

Custom playlists store ordered references to existing song files, so the same MP3 can appear in its folder and multiple playlists without creating copies or duplicate Wrapped identities. The full player shows the playlist name when playback started there. Playback order, shuffle, and queue changes stay within that playlist. Playlist definitions are stored in app data; chosen cover images are copied into app storage. The Wrapped backup covers listening history, not custom playlist definitions.

## Playing queue

Open **Queue** from the home screen, a folder's song list, or the full player whenever a song is loaded. Closing Queue returns to the screen it was opened from. Queue shows the current song at the top and the upcoming songs in playback order. The current song has animated playing bars. Drag a queued song by its handle to change the order, or remove it with the X button. The current song stays in place and keeps playing while the rest of the native playlist is updated. When repeat-all is on, songs that would play after the current folder or playlist wraps appear at the end of the queue. Manual queue changes are saved with playback state and restored after reopening.

**Clear Queue** asks for confirmation. Confirming leaves only the current song in the playlist and switches to repeat-one. Removing the last upcoming song has the same repeat-one result. If repeat-one is already active while other songs remain queued, the current song continues repeating until repeat-one is turned off.

## Lyrics

The full-screen player has a **LYRICS** action beside the current song title. Lyrics are fetched from LRCLIB only after the user taps it, and only for the current track. Synced LRC lines follow playback time and scroll automatically, including when opened partway through a song. Tap a synced line to seek to it; playback stays paused or playing as it was. Plain lyrics, instrumental tracks, missing results, and network failures each have a dedicated fallback state. Lyrics are not fetched for queued or background tracks.

The current Android release is version `1.7.11` (`versionCode` `89`). APK files keep the stable build filename `app-release.apk`; release identity is maintained internally in `app.json`. A copy of the verified optimized release is checked in at the project root as `mp3fy.apk`.

## Optional cross-device sync

Android and desktop now include an optional **Sync** screen for a private Cloudflare Worker + D1 backend. Once linked, it combines each device's listening contributions without recounting downloaded history, keeps offline listening locally, and preserves the separate external JSON backup. New Android listening also records album and playlist/folder duration for shared rankings. This integration is locally tested, and a private backend deployment with Ubuntu initialization has been verified. Android 1.7.8 has also been tested on a USB-connected phone: first linking, repeated sync, saved backup read-back, and automatic sync after a cold launch were verified.

See [Cloud sync setup and first-link choices](cloud-sync/README.md) before connecting existing history. Initialize from the desktop that already contains the combined history, then link the original imported phone using its Android-history option. Cloud sync covers Wrapped statistics; it does not transfer music files or playlist definitions.

After linking, listen normally on either device. Sync checks run on startup and roughly every minute while the app is open; Android also checks when returning to the foreground and pauses periodic checks in the background. For an immediate update, open Sync and press **Sync now** on the device you listened on, then on the receiving device. Android opens Sync from the cloud-sync icon in the library header; desktop uses **SYNC** in the sidebar. **Save Backup** still updates the separate external JSON file.

## mp3fy Wrapped

Wrapped records actual listening time while a track advances. A play counts once a listening session reaches 30 seconds, matching Spotify's published song-stream threshold. Paused time and jumps from seeking are excluded. Tracking starts with version 1.5.0; earlier listening cannot be recovered retroactively.

Each song is identified by a SHA-256 hash of its normalized MP3 filename, so copies with the same filename in different folders contribute to one Wrapped history. File URIs are still used to play the selected copy. Existing URI-based Wrapped histories are merged by filename when the database is upgraded. Renaming a file creates a new song identity. Artist and title come from ID3 tags when available, with filename-derived metadata as a fallback. Wrapped stores and credits the lead artist before `/`, `;`, or a `feat.`/`ft.`/`featuring` suffix. The player still shows the full credit from the MP3 tag. Existing Wrapped histories are corrected when upgraded. Wrapped displays the top five artists by listening time and the top five songs by counted plays for day, week, month, year, and all time. Earlier periods remain browsable when their rankings have been retained. The summary card shows the earliest recorded listening day; if older daily detail is gone, it can show the earliest retained month. For October 2026 history without a daily record, it uses 24 October 2026, when Wrapped first shipped, as a fallback. Each annual report also shows that year's longest listening day and biggest month.

Stats are stored locally in SQLite as per-track totals rather than a growing log of every playback event. Current Android code retains day, week, month, and year rankings indefinitely, alongside all-time totals; it has no date-based expiry. Older releases discarded some past daily and monthly detail. Surviving totals and broader rankings remain useful, but missing per-song daily records cannot reliably be reconstructed. The desktop importer preserves these legacy aggregates and can recover a missing monthly ranking only when the remaining aggregates reconcile exactly. One small total per day and month is also retained for annual milestones. These records do not modify MP3 files.

On every desktop platform, Wrapped's **Since** line and **Best days** rankings use spelled-out month names, such as **Since 24 October 2026** and **3 December 2026**. This display format does not change stored dates or listening statistics.

Android 1.7.9 also uses **D Month YYYY** for **Since**, matching desktop. Its date follows the selected day, Monday-based week, month, or year, bounded by when listening history began. All time keeps the history start. Historical Prev/Next navigation uses the selected historical period rather than today's date. Legacy histories with only a retained month keep their month-level precision instead of inventing a first listening day. These label calculations do not change statistics, backups, or sync credentials.

Android and desktop Sync screens show the time since the last successful sync (for example, **Last synced 5 mins ago**). The label refreshes while the screen is visible and when returning to it, including automatic syncs. Exact timestamps remain stored for compatibility; refreshing the label does not send a cloud request.

Android 1.7.10 keeps loaded playlist items stable and applies filename/title/shuffle/listed order as a separate native index permutation. Selecting a song in an unchanged queue seeks directly to its loaded item; loading a different queue uses a batched native transaction. Order changes preserve the current song and listening position, and rapid toggle requests advance from the latest requested mode. Existing URI-based saved queues remain compatible. Native next/previous and background playback follow the same order as the app's queue.

Android 1.7.11/versionCode 89 and Ubuntu desktop 0.1.9 were built from committed source (`1049ff6`, with packaged test fixture/documentation correction `24947d6`) and installed in place on the connected phone and Ubuntu system. Both TypeScript checks, all 75 Android host tests, 98 desktop host tests (one Windows-specific skip), and both packaged sync-screen integration tests passed. Installed checks confirmed relative labels on both devices and desktop foreground refresh without rewriting the persisted timestamp; library, playlists, encrypted connection, and the external-backup destination were retained. The phone continues automatically syncing every minute, so its relative label normally remains **just now** while online. Wording/aging and background cleanup are covered by controlled-clock tests. Windows/macOS share the changed UI but were not packaged or tested on those operating systems. APK SHA-256: `a1a9dfb681ff3012c6bda550765bc293812ea659a0d765a3e3f002684259b032`.

Previous queue release verification: Android 1.7.10/versionCode 88 was built from source commit `1a2056b`, using incremental Expo prebuild and the optimized Gradle release build, and installed in place on the connected phone. TypeScript, all 72 host tests, and all 10 native Android tests passed. On the same 46-song queue, Android tracing showed post-tap frame updates settling around 150–170 ms instead of the previously observed 1.3–1.7 seconds; this is a device-specific measurement, not a guarantee for every library size. Three rapid taps reached the expected third mode. Playback stayed active through order changes; queue drag/removal, native media next/previous, and exact queue restoration after a cold launch were verified. The existing library, Wrapped totals, backup file, and cloud connection were retained. No fatal or JavaScript exceptions appeared in the app-process logs. APK SHA-256: `5b2d3dbc47393c78e618bdefb147899eef66a9ed93c043dcb2c33c1e1defeb1a`.

Previous release verification: Android 1.7.9/versionCode 87 was built from source commit `074cb50` using incremental Expo prebuild and the optimized Gradle release build, then installed in place on the connected phone. TypeScript, all 68 host tests, and `git diff --check` passed. Physical checks covered all five Since labels, historical November/October navigation, two cold launches, retained 17 folders/1,052 tracks and 1,023 plays, existing sync credentials and successful sync, verified external-backup write/read-back, and retained/refreshed backup verification after restart. App-process logs showed no fatal or JavaScript exceptions. Temporary device UI dumps were removed. APK commit: `95061af`; SHA-256: `ce65fe6c9764123c0bf8aa2119d2ebddb03b1e3f1ed9a587246049b9174d21ee`.

Wrapped requires one backup folder before the app can be used. It keeps a single `mp3fy-wrapped.json` in that folder; the file survives uninstalling the app. On a fresh install, select the same folder and mp3fy automatically imports the existing JSON before playback can begin. New listening is then written back to that same file automatically, within about a minute and when the app goes to the background. The **Save Backup** button records current listening, saves a fresh snapshot, and reads the file back to verify it; the displayed time is the snapshot time. A first-time folder remains empty until Wrapped history is recorded or a manual backup is saved. The internal SQLite database is the live working store while the app is installed; the required JSON is its portable reinstall backup.

## Using the library

1. The user taps **Add folder**.
2. Android's system folder picker asks the user to choose a directory.
3. `mp3fy` remembers access to that selected directory.
4. The user can add additional directories from internal storage or an SD card.
5. The app recursively scans the selected directories and displays the MP3 files it finds.
6. Tapping a track starts local playback.
7. Playback can follow filename order, song title order, shuffle, or the order shown within the current folder or custom playlist; repeat the current source or current track; seek within a track; and move backward or forward through the queue.

Embedded album artwork in supported MP3 ID3 tags is extracted to the app cache and shown in the player and media controls when available. When present, the full-screen player uses the embedded ID3 title and contributing artist as its primary text, with album and track number shown as compact secondary metadata. Filename-derived title and artist text are used when tags are unavailable.

Folder artwork can be supplied by placing an image directly inside each selected folder. `folder.jpg`, `folder.jpeg`, `folder.png`, or `folder.webp` is preferred; common names such as `cover`, `artwork`, `albumart`, `album-art`, `thumbnail`, and `image` are also recognized. If no preferred name exists, the first supported image in the folder is used.

The app supports multiple selected folders. If selected folders overlap, the interface avoids presenting the same file as a confusing duplicate.

## Scope boundaries

- Read, display, and play existing `.mp3` files only.
- Do not download, rip, convert, move, rename, delete, or copy audio files.
- Do not identify songs from audio.
- Do not request unrestricted access to the entire device when user-selected folder access is sufficient.
- Preserve the user's existing files and folder structure.

## Technology

- Android: Expo, React Native, Android Storage Access Framework, `expo-file-system`, `expo-audio`, and `expo-sqlite`.
- Desktop: Electron, React, Vite, `music-metadata`, and SQLite through Electron’s Node runtime.
- Both applications use TypeScript.

## Android build and development

### Prerequisites

For a complete Android build, install the following before cloning/building:

- Node.js `20.19.4+`, `22.13.0+`, or `24.3.0+` (use a supported LTS release).
- Java Development Kit (JDK) 17 or 21, with `JAVA_HOME` set to the JDK installation. Release 1.7.8 was built with JDK 21.
- Android SDK (through Android Studio or the command-line tools), SDK Platform `36`, Android SDK Build-Tools `36.0.0`, NDK `27.1.12297006`, and CMake `3.22.1`.
- An Android emulator or a USB-debugging-enabled Android device if you want to install or launch the APK locally.

Make sure `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) points to the Android SDK directory. On Windows, it is commonly `%LOCALAPPDATA%\\Android\\Sdk`.

### Install and build the release APK

From a fresh clone, run these commands from the repository root:

```bash
git clone <repository-url>
cd mp3fy
npm ci
npx expo prebuild --platform android
```

`npm ci` uses the committed `package-lock.json` and runs the `patch-package` post-install step required by this project. Do not use `--ignore-scripts`.

The `android/` directory is generated and ignored by Git, so `npx expo prebuild --platform android` is required after cloning. It applies the Expo configuration and the local `expo-audio` plugin before Gradle builds the app.

Build the release APK with Gradle:

```bash
# Windows PowerShell
cd android
.\\gradlew.bat assembleRelease

# macOS/Linux (use this instead of the Windows commands)
cd android
./gradlew assembleRelease
```

The APK will be created at:

```text
android/app/build/outputs/apk/release/app-release.apk
```

Release builds enable Hermes/R8 resource shrinking, bundle compression, compressed native-library packaging, and the `arm64-v8a` production ABI by default to keep the APK small. To build for an emulator or another ABI, override the architecture property, for example `./gradlew assembleRelease -PreactNativeArchitectures=x86_64`.

The local release build uses the generated debug keystore, so it is suitable for local testing and installation, not Play Store distribution. For an attached device or running emulator, this command builds and installs the release variant in one step:

```bash
npx expo run:android --variant release
```

To install the generated APK manually with Android Debug Bridge (ADB):

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

To install the checked-in root APK instead:

```bash
adb install -r mp3fy.apk
```

### Development build

The app requires a custom native Android build for the folder picker, storage scanning, and background playback configuration. Expo Go alone is not sufficient for the complete app.

```bash
npm run start:mobile
npx expo run:android
```

The first `npx expo run:android` also generates the native Android project when it is missing.

## Android playback regression checks

Run the TypeScript and JavaScript checks from the repository root:

```powershell
npx tsc --noEmit
node --experimental-sqlite --test tests/*.test.cjs
git diff --check
```

After generating `android/`, run the native audio regressions without a connected device:

```powershell
Push-Location android
.\gradlew.bat -I ..\tests\android-audio.gradle :expo-audio-local:testReleaseUnitTest
Pop-Location
```

The test-only Gradle script adds Robolectric/JUnit dependencies to that invocation; they are not included in the APK. Tests exercise audio focus across buffering and remote playback, stable service sessions, late metadata rejection, and next/previous commands, duration, and progress through a real Media3 media controller. The patched player attaches metadata to native playlist items with URI-based media IDs instead of overriding the active track globally.

These host tests do not verify a particular car's hardware or firmware. For Uconnect, check with the phone locked and mp3fy in the background: select a track in the app, use the car's next/previous controls repeatedly between songs with different durations, let a song advance automatically, and pause/resume. Confirm the title and duration follow each song, progress advances only during playback, and audio continues beyond the first few seconds. Also check that Garmin reports the current mp3fy track after switching from Spotify. Avoid changing files or clearing app data during these checks.

## Privacy and storage access

Both apps read local MP3s from selected folders; Wrapped history stays local unless the user copies or shares a backup or explicitly enables private cloud sync. Lyrics are requested from LRCLIB only when opened. Wrapped exports contain listening history, not the MP3 files or custom playlist definitions.

The Android app uses Android's user-controlled folder picker so the user chooses exactly which directories `mp3fy` can read. It scans only those selected directory trees and plays only local files. It does not edit the MP3 files.

## Official reference

- [Android Storage Access Framework: access documents and other files](https://developer.android.com/training/data-storage/shared/documents-files)
- [LRCLIB API documentation](https://lrclib.net/docs)
