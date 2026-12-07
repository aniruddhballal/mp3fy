import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerDMG } from '@electron-forge/maker-dmg';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { VitePlugin } from '@electron-forge/plugin-vite';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    // Electron's npm package ships the trusted hashes for this exact version.
    // Validate cached archives without fetching SHASUMS256.txt on every build.
    download: { checksums: JSON.parse(readFileSync(require.resolve('electron/checksums.json'), 'utf8')) },
    icon: path.resolve(__dirname, 'assets/icon'),
    extraResource: [path.resolve(__dirname, 'assets/icon.png'), path.resolve(__dirname, 'assets/icon.ico'), path.resolve(__dirname, 'assets/gnome-idle-guard.py')],
  },
  makers: [
    new MakerSquirrel({
      name: 'mp3fy',
      setupIcon: path.resolve(__dirname, 'assets/icon.ico'),
      // NuGet requires a valid URL; installation supplies app.ico locally.
      iconUrl: 'https://raw.githubusercontent.com/aniruddhballal/mp3fy/main/assets/icon.png',
    }, ['win32']),
    new MakerDeb({
      options: {
        name: 'mp3fy-desktop',
        bin: 'mp3fy',
        productName: 'mp3fy',
        genericName: 'Music Player',
        description: 'Local MP3 music player with playlists, synced lyrics, and Wrapped listening history.',
        maintainer: 'mp3fy',
        categories: ['AudioVideo', 'Audio'],
        section: 'sound',
        depends: ['python3-gi'],
        desktopTemplate: path.resolve(__dirname, 'assets/linux-desktop.ejs'),
        icon: path.resolve(__dirname, 'assets/icon.png'),
      },
    }, ['linux']),
    new MakerDMG({}, ['darwin']),
    new MakerZIP({}, ['darwin', 'linux']),
  ],
  plugins: [
    new VitePlugin({
      build: [
        { entry: 'src/main.ts', config: 'vite.main.config.ts' },
        { entry: 'src/preload.ts', config: 'vite.preload.config.ts' },
      ],
      renderer: [
        { name: 'main_window', config: 'vite.renderer.config.ts' },
      ],
    }),
  ],
};

export default config;
