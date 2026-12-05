# Windows desktop 0.1.4

## How the desktop app evolved

Desktop began with the Windows-first Electron shell in `70a5a71` on 3 December 2026. The subsequent slices added scanning, metadata, playback restoration, playlists, queue controls, lyrics, Wrapped, and media keys. `DESKTOP_APP_PLAN.md` records that original Windows-first scope.

Ubuntu packaging began with `c591ac3` and `fc7e65d` for 0.1.2. Those changes fixed POSIX folder identity and the production renderer output path. `UBUNTU_RELEASE.md` records that historical release, including limitations that later commits addressed; it is not the current feature inventory.

Later shared work added cold playback restoration, persisted sorting and displayed-order queues, drag reordering, bulk subfolder import, bounded artwork loading, SQLite history, richer Wrapped rankings, Android history merging, required external backups, and optional private sync. Windows defaults were added in `a64d02b`. Ubuntu and Windows use the same implementation, so this release packages those accumulated changes on Windows rather than duplicating them in a separate port.

## Windows fixes

The existing app did not consume Squirrel lifecycle events. A production-package regression reproduced `--squirrel-obsolete` starting the normal app instead of exiting. Install/update/uninstall invocations also lacked shortcut management. The Windows lifecycle handler now runs before the single-instance lock and startup services. It creates or removes shortcuts through Squirrel's `Update.exe`, waits for the child command to close, and exits without initializing library/history/backup services. First-run and normal launches continue normally.

The shared Wrapped UI integration test also assumed Ubuntu's named-month display on every OS. Its expectation now follows the existing platform contract: named months on Linux, numeric dates on Windows/macOS. Stored history and date presentation are unchanged.

## Build and verification

Build from the repository root with `npm run build:windows`. The desktop package version is 0.1.4, independent of Android 1.7.8/versionCode 86. No Android APK or phone update is part of this desktop release.

The installer is `desktop/out/make/squirrel.windows/x64/Setup.exe`; the unpacked executable is `desktop/out/mp3fy-win32-x64/mp3fy.exe`. Generated packages remain ignored, as specified in the main README.

Validation covers desktop and Android TypeScript/host tests, Windows production-package integration tests with isolated profiles and generated MP3 fixtures, and installer version inspection. Integration checks cover backup setup/save/exit, sync setup, playback and seeking, cold restoration, sorting and queue persistence, artwork loading, single-instance behavior, retained Wrapped aggregates, responsive rankings, and obsolete installer events.

Audible playback on the user's audio devices, hardware media keys, real folder-picker interaction, and live private-cloud linking require hands-on checks. Automated runs do not use or overwrite the user's music, real profile, external backup, or cloud connection.
