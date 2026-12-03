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

Folder lists default to song-title ascending order. Click the **Title** or **Album** column heading to cycle ascending, descending, and original order; an arrow shows the active sort direction. The **#** heading offers the same cycle only when every song in the folder has the same nonempty album tag. Track numbers sort numerically. Sort choices are remembered per folder. Custom playlists return to their manual order on the third click without rewriting the playlist.

Selecting a song builds its queue from the displayed list (including the current search filter), with that song first, followed by the songs below it, then those above it. The player's **Playback order** icon cycles through as-listed, filename, title, artist, and shuffle ordering; its hover tooltip names the current and next modes. **As listed** restores the source order captured when playback started. These controls change the current queue without interrupting the song or borrowing tracks from another folder you browse. Sorting a view alone leaves an existing queue unchanged until you select a song from that view.

Drag queue rows using their grip to reorder them; crosses remove individual queued songs. The current song stays pinned and shows the same playing/paused bars as the song list. Keyboard users can focus a movable queue row and use Alt+Up/Down to move it within the same side of the current song.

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

Launch **mp3fy** from the application menu or run `mp3fy-desktop`. The installed package uses the same renderer and CSS as Windows, with Ubuntu's native window frame and file dialogs. No separate Linux UI is maintained. State normally lives under `~/.config/mp3fy/` (or under `XDG_CONFIG_HOME` when configured). Library settings and playback use `mp3fy-desktop-state.json`; Wrapped history uses `mp3fy-wrapped.db`. The first SQLite migration preserves the original JSON as `mp3fy-desktop-state.json.pre-sqlite.json`. These files are outside the application build directory and survive rebuilds.

Android v1 Wrapped imports preserve all-time, daily, weekly, monthly, and yearly data that the backup contains. Songs are matched conservatively to local files; ambiguous identities remain separate. Original Android snapshots are retained in SQLite and desktop exports, duplicate snapshots are ignored, and later cumulative exports from the same phone add only previously unseen counters. Unknown backup versions are rejected before saving. Older dates with only aggregate totals remain usable without inventing per-song daily records.

On first launch, selecting a permanent Wrapped backup folder is required before using the library. Save updates `mp3fy-wrapped.json` in that same folder without another file dialog; listening changes are also saved automatically after 60 seconds and on normal exit. The backup location and last saved time are shown in Wrapped. A fresh installation can restore an existing valid backup when selecting its folder. An existing file is preserved as a `.previous.json` copy before first replacement, and failed writes leave the previous backup intact.

Startup displays the cached library while metadata refreshes in batches. Artwork loads for visible tracks as 384-pixel thumbnails. On Linux with the NVIDIA driver loaded, the app uses software rendering to avoid the reproduced ANGLE/OpenGL GPU watchdog crashes. Launching the same profile again focuses the existing window.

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

## Playback restoration regression

With Node 22.12+ and a graphical desktop session, run `npm run test:restore` from `desktop/`. This launches Electron with isolated temporary profiles and a generated silent MP3 fixture. It checks restoration with and without a cached library, background refresh, saved position, a normal window close/reopen, retained Wrapped history, and clearing the player when its folder is explicitly removed. It never uses your real library or app-data directory.

To run the same regression against a production package, build with `npm run package`, then run:

```sh
MP3FY_TEST_APP="$PWD/out/mp3fy-linux-x64/mp3fy" npm run test:restore
```

Run `npm run test:e2e` for both restoration and sorting/queue regressions. These also cover track-number eligibility, ascending/descending lists, queue wrapping, player order overrides across folder navigation, and persistence across a cold restart. The same `MP3FY_TEST_APP` variable selects a packaged executable for the full suite.
