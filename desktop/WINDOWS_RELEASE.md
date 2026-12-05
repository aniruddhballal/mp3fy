# Windows desktop releases

## Desktop 0.1.6: consistent Wrapped dates

Wrapped's **Since** and **Best days** dates now use **D Month YYYY** on Windows, Linux, and macOS, matching the existing Ubuntu presentation. For example, `Since 24 10 2026` becomes `Since 24 October 2026`. The formatter previously branched on Linux and returned numeric dates everywhere else. The fix removes that platform restriction and the dashboard's formatting-only platform prop. Stored calendar keys, statistics, period boundaries, and sync contributions are unchanged.

Date-format regression tests reproduced the Windows discrepancy before the fix. Tests cover named months, unpadded days, leap-day presentation, malformed inputs, and the actual Wrapped UI. Source commit `0fcd345` implements the fix; `feab02b` also fixes packaging's network dependency by validating cached Electron archives against checksums shipped in the installed Electron npm package. Checksum verification stays enabled. This avoids the observed timeout fetching GitHub's checksum text file despite a valid cached runtime.

The Windows installer is `desktop/out/make/squirrel.windows/x64/mp3fy-0.1.6 Setup.exe`. Android remains 1.7.8/versionCode 86; this is a desktop-only update.

Verified release: desktop and Android typechecks passed, all 88 desktop and 62 Android host tests passed, the production Wrapped UI regression passed, and `git diff --check` passed. Installation exited with code 0 and the installed executable reports 0.1.6. In the real Windows profile, Wrapped displayed **Since 24 October 2026** and named-month best days including **25 November 2026** and **3 December 2026**. The encrypted connection was preserved; cold-launch automatic sync, an unchanged repeated sync, and merged external-backup read-back succeeded. Playback restored paused. Test profiles were removed. No Android APK or phone installation was performed.

Installer SHA-256: `06922a619dfc43907129f07135764b733a63d82310b2c27d3972a000ec77339f`. Source was committed through `feab02b` before packaging. Generated installers remain ignored build artifacts; there is no separate binary commit. Linux/macOS use the same platform-independent formatter but were not rebuilt or installed on this Windows host.

## Desktop 0.1.5: shared Android branding

All desktop targets now derive their native icons from Android's existing black **mp3** wordmark and white adaptive-icon background. Windows embeds the logo in the executable and Setup installer, uses it for shortcuts and the window, and replaces Squirrel's cached `app.ico` during install/update. Linux packages and windows use the shared PNG, and macOS packaging uses the matching ICNS. No Android artwork or Android release identity changed.

Previously, only Debian packaging supplied a product icon. Windows executable/installer and macOS packaging had no icon configured, so Electron's stock artwork remained. The fix configures each native packaging layer and bundles the runtime window/uninstall icons. A reproducible conversion script and source-hash checks keep the desktop assets tied to Android's artwork. Small Windows icon frames use DIB encoding for compatibility with shell and System.Drawing readers; the 256px frame uses PNG.

Source through `e864e56` includes the branding, focused regression coverage, and a correction to an existing backup test that assumed writes completed inside a fixed 500 ms polling window. That test now awaits the backup completion notification. Desktop typecheck and all 87 host tests passed; Android typecheck and all 62 host tests passed; all 11 production-app integration checks passed. Final native assets passed focused checks after the compatibility adjustment. Windows 0.1.5 is packaged independently of Android 1.7.8/versionCode 86; no APK or phone update is included.

The installer is `desktop/out/make/squirrel.windows/x64/mp3fy-0.1.5 Setup.exe`. Linux/macOS branding is configured and their native files are validated, but their packages were not rebuilt or installed from this Windows system.

Windows 0.1.5 installation completed with exit code 0. Native executable, installer, and shortcut-target icons matched the Android-derived ICO pixel for pixel. Installed window PNG and cached uninstall ICO matched their source hashes; Apps & Features reports 0.1.5 and points to the updated icon. Desktop and Start menu shortcuts were verified and Windows shell item-refresh notifications were sent. Five focused installed-app checks passed for backups, cold playback restoration, and installer events. The real profile retained the exact encrypted connection, device identity, and Windows listening contribution; automatic sync after the upgrade succeeded, and the merged external backup was saved and read back.

Installer SHA-256: `210a97483173bdb8ee13f03a2d27873425b8f6a73b2c2f015159d794cefc1ba0`. Built from source through `e864e56` (branding begins in `b24b310`). Generated installers remain ignored rather than committed separately. Android remains 1.7.8/versionCode 86; no phone update was performed.

## Desktop 0.1.4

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
