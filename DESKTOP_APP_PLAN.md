# mp3fy Desktop App Plan

mp3fy will remain an Android app and gain a separate cross-platform desktop app in the same repository.

## Platform priority

1. Windows
2. Ubuntu/Linux
3. macOS, if practical

## Technical direction

Build the desktop app with **Electron + React + TypeScript**. Use Electron Forge for development, packaging, installers, and release artifacts.

Electron is preferred because it keeps the desktop implementation in the existing JavaScript/TypeScript ecosystem, supports Windows/Linux/macOS from one desktop codebase, and provides mature filesystem and desktop-process integration. Tauri is a possible future alternative if application size becomes more important than avoiding a Rust native layer.

Do not use React Native Windows as the primary desktop strategy: Windows and macOS have separate React Native implementations, while Ubuntu would require another platform implementation.

## Repository/code structure

Keep the current Expo/React Native Android app intact initially. Add the desktop implementation under its own top-level directory:

```text
desktop/
  src/main/       Electron main process and OS integration
  src/preload/    Typed, restricted IPC bridge
  src/renderer/   React + TypeScript desktop UI
  src/platform/   Windows/Linux/macOS adapters
  src/library/    Desktop scanning and metadata services
  src/playback/   Desktop playback services
  src/storage/    Desktop persistence and migrations
```

The renderer must not access Node or the filesystem directly. Desktop capabilities should go through a typed preload/main-process API. Platform-specific behavior belongs behind adapters.

## Sharing Android logic

Do not perform a large Android refactor before desktop work begins. Rewrite the desktop UI and desktop platform services separately, then extract only genuinely platform-neutral logic into a future `packages/shared/` directory.

Good sharing candidates include domain types, queue/playback-order rules, playlist models, Wrapped calculations, validation, and serialization. Do not share files that depend on React Native, Expo, Android URIs, Android permissions, or Android audio APIs.

## Windows kickoff defaults

Start with a Windows 10/11 x64 build and a user-level `.exe` installer. The first vertical slice should prove the desktop shell, folder selection, recursive MP3 scanning, playback, and persistence before porting the remaining screens.

Desktop app data belongs in Electron's per-user application-data directory, never beside the installed executable or inside the user's music folders. Android Storage Access Framework URIs cannot be reused as Windows paths; desktop library entries must use native desktop paths behind a platform-neutral library interface. Portable Wrapped JSON backup compatibility should be handled separately from library-path migration.

## Installation and releases

- Windows: signed `.exe` installer first; portable ZIP can be added later.
- Ubuntu/Linux: `.deb` first, with AppImage as a convenient distribution option.
- macOS: `.dmg` when macOS support is activated; signing and notarization will be required for polished distribution.

Build each target on its native CI runner: Windows on Windows, Linux on Ubuntu, and macOS on macOS. Keep desktop release artifacts and configuration inside this repository. Do not make users run patch scripts or modify another installed application.

## SpotX codewise lesson

SpotX is useful as an example of cross-platform organization: it has separate Windows PowerShell and Linux/macOS Bash implementations, detects the platform and installation layout, handles version differences, and has platform-specific packaging/update behavior. It is not a model for mp3fy's application architecture because it patches an existing installed client.

References: [SpotX](https://github.com/SpotX-Official/SpotX), [SpotX-Bash](https://github.com/SpotX-Official/SpotX-Bash), [Electron Forge](https://www.electronforge.io/).
