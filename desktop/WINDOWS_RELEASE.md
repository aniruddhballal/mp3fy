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

The installer is `desktop/out/make/squirrel.windows/x64/mp3fy-0.1.4 Setup.exe`; the unpacked executable is `desktop/out/mp3fy-win32-x64/mp3fy.exe`. Generated packages remain ignored, as specified in the main README.

Validation covers desktop and Android TypeScript/host tests, Windows production-package integration tests with isolated profiles and generated MP3 fixtures, and installer version inspection. Integration checks cover backup setup/save/exit, sync setup, playback and seeking, cold restoration, sorting and queue persistence, artwork loading, single-instance behavior, retained Wrapped aggregates, responsive rankings, and obsolete installer events.

Audible playback on the user's audio devices, hardware media keys, real folder-picker interaction, and live private-cloud linking require hands-on checks. Automated runs do not use or overwrite the user's music, real profile, external backup, or cloud connection.

## Verified Windows release, 5 December 2026

- Packaged from source commit `e1900aa`.
- Installer SHA-256: `45220b377b2bd075cb844efe93f883581901ef97ed8c930832e5c8317e58025d`.
- Desktop typecheck and 83 host tests passed; Android typecheck and 62 host tests passed; `git diff --check` passed.
- All 11 production-package integration tests passed on Windows x64, including the previously failing installer lifecycle and platform date checks.
- The Squirrel package manifest and Windows executable both report version 0.1.4.
- Installed for the current Windows user with installer exit code 0. Verified the installed executable's version plus desktop and Start menu shortcuts.
- The installed executable hash matches the packaged build. Five focused integration checks also passed against the installed copy: backup gating, save/normal-exit persistence, cached and uncached cold playback restoration, and obsolete installer events. Test profiles and generated music were removed afterward.
- Desktop installers remain ignored build artifacts; there is no binary/package commit or Android APK update for this release.

## Windows private sync linked, 5 December 2026

The installed Windows 0.1.4 app is linked as **Windows desktop** to the existing private backend. Backend source commit `e7d3d1d` adds an optional second credential; the original credential and D1 database remain unchanged. This required no desktop rebuild, phone update, or shared-history reinitialization.

Windows was linked using **Add this device's separate history**, as confirmed by the user. Its 1 play and 81.757688 seconds were added to the existing 1,022 shared plays, producing 1,023 plays. A repeated sync and a cold-launch automatic sync left the Windows contribution unchanged. The merged external backup was saved and read back successfully. The Windows connection key is stored encrypted in its application profile; no keys were printed or committed.

Backend typecheck, all 8 backend tests, a deployment dry run, and the local workerd/D1 runtime smoke test passed. The smoke harness now stops the Windows child process tree and allows bounded cleanup of observed transient Windows file locks. Temporary runtime fixtures were removed. The deployed Worker version is `9312a794-9f91-4de6-aafd-e4e3cc327010`.

Ubuntu was unavailable for a direct end-to-end check. Both primary and secondary secret bindings remain present in Cloudflare, and regression tests verify that both credentials are accepted while invalid credentials are rejected.
