# mp3fy desktop plan

## Product scope

- Keep the existing Android app unchanged while building a separate desktop implementation in `desktop/`.
- Target order: Windows first, Ubuntu/Linux second, macOS if practical.
- Desktop behavior should match the Android app wherever the platform allows it.
- Keep user music, playback state, playlists, Wrapped history, and backups safe.

## Technical decisions

- Use Electron + React + TypeScript + Vite, packaged with Electron Forge.
- Keep filesystem and native APIs in Electron main/preload processes; the renderer uses typed IPC only.
- Use per-user Electron app data for desktop state, with atomic JSON persistence.
- Windows is the first release target; package an installer, then add Linux `.deb`/AppImage and macOS `.dmg` when ready.
- Android SAF URIs and desktop paths are different. Share data contracts and portable Wrapped backups, not platform path code.
- Extract platform-neutral logic only when a second implementation needs it; do not destabilize the Android app prematurely.

## Current desktop slices

- Folder scanning, multiple-folder persistence/removal, MP3 metadata/artwork, playback, playback persistence, playlists with artwork and ordering controls, queue ordering/repeat/shuffle, search, synced LRCLIB lyrics, Wrapped tracking with artist summaries, Wrapped backup import/export, keyboard shortcuts, and global media-key controls.
- Mobile-parity UI now includes a home/folders screen, playlist rows, folder artwork cards, folder detail views, a full player, custom seeking, interactive synced lyrics, queue reorder controls, confirmation flows, and period tabs for Wrapped.
- Each feature should be kept in a focused commit so a previous stage can be tested or reverted.

## Validation

```powershell
npm --prefix desktop run test
npm --prefix desktop run typecheck
npm --prefix desktop run package
```

Before a release, also run the root Android checks and `git diff --check`; build platform installers only from a committed source state.

## Verification matrix

- Automated: library scanning/fallback metadata, media full/range responses, playback ordering/repeat/shuffle/queue movement, search, playlists, lyrics parsing/fetch results, Wrapped tracking/periods/backups, folder boundaries, and keyboard shortcuts.
- Smoke-tested: Electron development startup, production packaging, Windows Squirrel installer generation, root Android TypeScript, and all Android host tests.
- Human click-through still required with a real MP3 library for audio-device behavior, OS media keys, artwork rendering, lyrics network results, and Windows installer UX.
