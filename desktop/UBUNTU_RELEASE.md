# Ubuntu desktop releases

## Desktop 0.1.7: installed and verified on Ubuntu

On 7 December 2026, the current shared desktop source was packaged for Ubuntu x86-64 and installed for the current user. The standalone application lives under `~/.local/share/mp3fy-app/releases/0.1.7/`; `current` selects that release, and `~/.local/share/applications/mp3fy.desktop` registers it with the application menu. No administrator password or repository checkout is needed to launch the installed copy. This is a per-user installation, not a registered system-wide Debian package.

A coherent SQLite safety backup, profile settings, encrypted connection, and external Wrapped JSON were preserved before the real-profile launch. The installed app retained its existing sync device identity and credential, all library folders, and backup destination. Live sync pulled the existing shared history; a repeated sync left the totals unchanged, and the external backup saved successfully. The existing primary key continues to work with the same backend that accepts the Windows secondary key. No credentials were printed or committed, and no connection or baseline was reinitialized.

Validation: desktop typecheck passed; 92 desktop host tests and 11 installed-production integration tests passed, with one Windows-specific check skipped in each suite. `desktop-file-validate` passed, GNOME/Gio recognized the entry as visible, and the installed ASAR reports version 0.1.7. The application was launched through its registered desktop entry. A fresh backup is retained outside the repo. Android source/version/APK were unchanged.

See [desktop installation and updates](README.md#ubuntu-packaging-and-updates) for the distinction between per-user and Debian installations. The 0.1.2 notes below are historical and do not describe the current feature set or installation status.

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
