# Ubuntu desktop releases

## Desktop 0.1.9: relative sync age

The shared desktop Sync panel now shows elapsed time, such as **Last synced 5 mins ago**, using the same formatter as Android 1.7.11. It refreshes local status every 30 seconds while visible and immediately on focus/return to the foreground. Background polling stops when the panel is hidden or unmounted. Exact persisted timestamps and the sync protocol are unchanged; display refreshes do not contact the cloud. Tests cover wording boundaries, clock skew, missing timestamps, suspended timers, stale reads, and a packaged desktop screen changing from five to seven minutes after a simulated foreground clock advance.

Ubuntu 0.1.9 was installed in place and verified against the existing profile. The relative label and focus refresh worked; the exact saved timestamp, encrypted connection, selected folders, playlists, and successful external-backup status were preserved. Desktop typecheck, 98 host tests (one Windows-only skip), and two packaged sync-screen integration tests passed. Debian installer SHA-256: `d394f127c4ab1d6f2161408e354c74e8315bda32573f90e4d4b8a5d83282c06c`.

## Desktop 0.1.8: GNOME idle policy during audio playback

An isolated playback regression confirmed that the installed Chromium runtime requests X11 screensaver suspension during audio-only playback, despite requesting only GNOME's machine-suspend inhibitor (flag 4). A newer stable Electron runtime reproduced the same native request, so the existing Electron dependency was retained rather than shipping an ineffective runtime upgrade.

The GNOME-only fallback uses an event-driven Mutter idle watch while playback is audible. It reads the existing idle/lock settings, respects other idle inhibitors, and asks GNOME to lock or blank when the configured deadline is reached. It does not change system preferences, simulate activity, remove other applications' inhibitors, pause audio, or force machine suspend. Tests cover policy changes, disabled locking/idle, lock delays, other inhibitors, helper lifecycle, and the real Mutter callback while audio advances. The integration probe replaces lock activation with a recorder so automated tests do not lock the developer's desktop.


Version 0.1.8 was installed in place through Ubuntu administrator authentication. The installed helper starts during audible playback and stops on pause; audio progresses while it runs. The existing library and encrypted sync credential were preserved, the external backup reports no error, and the root-owned sandbox helper remains in place. Desktop typecheck passed; 95 host tests and 12 production integration tests passed, with one Windows-specific test skipped in each suite. A full unattended five-minute lock cycle was not forced during the active desktop session.

Installer SHA-256: `4de33338b7fe9840ca8ee8a14a72177204dac6c6c2556e4806101e56ed2b7e83`. Packaged source: `c872140`. Android source, release identifiers, and APK were unchanged.

## Desktop 0.1.7: system installation and GNOME launch verified

On 7 December 2026, the current shared desktop source was packaged for Ubuntu x86-64. The first user-local unpacked installation passed terminal-based tests but failed when opened from GNOME search: the journal reported that its user-owned `chrome-sandbox` did not meet the required root ownership and mode `4755`. The terminal environment did not reproduce GNOME's sandbox restriction.

The durable fix was to build and install `mp3fy-desktop_0.1.7_amd64.deb` through Ubuntu administrator authentication. The installed helper at `/usr/lib/mp3fy-desktop/chrome-sandbox` is root-owned with mode `4755`. The old user-local launcher and unpacked copy were removed, leaving the system entry `/usr/share/applications/mp3fy-desktop.desktop` and command `/usr/bin/mp3fy-desktop`. Sandboxing remains enabled.

The exact user workflow was verified: open GNOME overview, type **mp3fy**, and press Enter. GNOME started the system-installed app in its own application scope, its window appeared, and the previous sandbox fatal error did not recur. This verification uses the GNOME launch context, not just a terminal process.

A coherent SQLite safety backup, settings, encrypted connection, and external Wrapped JSON were preserved before installation. The existing profile, sync identity, credential, library folders, and backup destination were retained. Live shared sync and an unchanged repeated sync were verified, and the external backup saved successfully. The Windows secondary credential accesses the same backend as the Ubuntu/Android primary credential; no baseline was reset.

Desktop typecheck passed; 92 desktop host tests and 11 production integration tests passed, with one Windows-specific check skipped in each suite. The packaged ASAR and installed Debian package report 0.1.7. The generated Debian installer remains an ignored build artifact. Android source/version/APK were unchanged.

See [desktop installation and updates](README.md#ubuntu-packaging-and-updates). The 0.1.2 notes below are historical.

## Desktop 0.1.2 (historical)

Built on Ubuntu 24.04 LTS for x86-64 (Debian architecture `amd64`).

### Artifacts and source

- Installer: repository-root `mp3fy-ubuntu.deb` (package `mp3fy-desktop`, version `0.1.2`).
- SHA-256: `e793020900c1161bcc7b7e66aa632e8c2b838d9b301f9f8527991d95bac28915`.
- Source commits: `c591ac3` (Ubuntu packaging and Linux folder identity), `fc7e65d` (packaged renderer output fix).
- Additional generated ZIP: `desktop/out/make/zip/linux/x64/mp3fy-linux-x64-0.1.2.zip`.

Install from the repository root with `sudo apt install ./mp3fy-ubuntu.deb`, then open **mp3fy** from the application menu or run `mp3fy-desktop`.

Ubuntu and Windows use the same renderer, CSS, icons, and feature code. Native window frames, dialogs, and available system fonts follow the OS. Android source, version/versionCode, and APK are unchanged; no phone installation was performed.

### Fixes required for Ubuntu packaging

Folder comparisons previously lowercased every path and treated every backslash as a separator. Linux permits distinct case-sensitive paths and literal backslashes in filenames. Windows drive/UNC paths retain their previous comparison behavior; POSIX paths now retain their identity. Regression tests reproduced both failures before the fix.

A production launch initially failed with `ERR_FILE_NOT_FOUND`: the custom Vite renderer root moved Forge's relative output directory beneath `src/renderer`, while Electron loaded `.vite/renderer/main_window/index.html` from the package root. The renderer now uses an absolute output directory. A regression test reproduced the mismatch before the fix; the rebuilt ASAR contains the expected HTML, JS, and CSS.

### Validation

- Desktop TypeScript check and all 28 desktop tests passed.
- Root Android TypeScript check and all 58 host tests passed.
- `git diff --check` passed.
- `npm run make:ubuntu` generated the `.deb` and ZIP from committed source.
- Verified Debian and bundled app versions, amd64 architecture, application-menu entry, icon, executable symlink, and root-owned mode-4755 sandbox helper.
- `desktop-file-validate` passed. `apt-get -s install` resolved the package on Ubuntu 24.04 without additional dependencies. Packaged executable had no missing linked libraries.
- Launched the production app on Ubuntu's X display with its normal sandbox settings, an isolated temporary profile, and generated MP3 fixtures. Verified the rendered UI, preload IPC, recursive folder scan, metadata fallback, playback progress, seeking via actual mouse input, next-track playback, queue display, pause, and Wrapped qualified-play tracking after 30 seconds. Verified persisted position/history on disk and retained library/history after a cold restart. No renderer exceptions occurred in that workflow.
- System-wide installation was not performed because sudo requires credentials. Audible speaker output, real-library artwork, network lyrics, backup dialogs, and hardware media keys still need hands-on testing. The smoke test did not establish complete feature parity.

### Existing shared desktop limitations

These remain deferred under the request to focus on Ubuntu packaging:

- Playlist creation/rename use `window.prompt()`, which throws `prompt() is not supported.` in Electron (confirmed in this Ubuntu build).
- Cold-launch rescanning can clear the restored current track. The smoke test retained position/history in storage but displayed “Nothing selected” after restart.
- Queue consistency after folder removal and silent persistence error handling remain review findings from the shared implementation.

Temporary test profiles, synthetic music, scripts, and screenshots were removed after validation. User music and app data were not used or changed.
