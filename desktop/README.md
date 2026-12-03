# mp3fy Desktop

The Windows, Ubuntu/Linux, and macOS targets share the same Electron main/preload code, React interface, styles, and features. The Expo Android app at the repository root is built separately.

## Development

From `desktop/`:

```sh
npm ci
npm start
```

`npm start` also works from the repository root. The launcher automatically uses Node 22 when the system Node is older than 22.12, without replacing your system installation. The first such launch requires internet to download that runtime; npm caches it for later launches. It also removes an inherited `ELECTRON_RUN_AS_NODE` setting so Electron opens a window normally. Keep Node 22.12 or newer for running the build and test commands directly.

The root Android development server is available with `npm run start:mobile`.

The desktop app includes local MP3 folders, metadata/artwork, playback and editable queues, playlists, search, synced lyrics, Wrapped history, and backup import/export. Desktop state is stored in Electron's per-user app data directory; music files are read only.

## Ubuntu build and installation

Build on Ubuntu with the Debian packaging tools installed:

```sh
sudo apt install fakeroot dpkg
npm ci
npm test
npm run typecheck
npm run make:ubuntu
```

The x86-64 installer is written to `out/make/deb/x64/mp3fy-desktop_<version>_amd64.deb`. A ZIP of the packaged application is also written under `out/make/zip/linux/x64/`. Use the `.deb` for normal installation: it registers the application menu entry and installs Electron's sandbox helper with the required permissions.

```sh
sudo apt install ./out/make/deb/x64/mp3fy-desktop_0.1.2_amd64.deb
mp3fy-desktop
```

Launch **mp3fy** from the application menu or run `mp3fy-desktop`. The installed package uses the same renderer and CSS as Windows, with Ubuntu's native window frame and file dialogs. No separate Linux UI is maintained. State normally lives at `~/.config/mp3fy-desktop/mp3fy-desktop-state.json` (or under `XDG_CONFIG_HOME` when configured).

For other Linux architectures, build on the target architecture with `npm run make -- --platform=linux --arch=arm64`, for example. Only the x86-64 Ubuntu build is validated for this release.

## Other targets and checks

```sh
npm run typecheck
npm test
npm run package
npm run make
```

`make` selects the host platform's makers: Squirrel on Windows, Debian/ZIP on Linux, and DMG/ZIP on macOS. Build installers from a committed source state. Run the root Android TypeScript and host regression checks before a release, as described in `DESKTOP_APP_PLAN.md`.

Before considering a desktop release fully tested, exercise a real MP3 library: folder selection and restart, metadata/artwork, playback and seeking, queue controls, playlists, lyrics, Wrapped backups, and OS media keys. Automated tests do not establish audible output or hardware media-key behavior.
