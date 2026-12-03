# mp3fy Desktop

The desktop implementation lives here and is built separately from the Expo Android app at the repository root.

## Development

```powershell
npm install
npm start
```

## Checks and packaging

```powershell
npm run typecheck
npm run package
npm run make
```

The initial desktop shell uses Electron, React, TypeScript, Vite, and Electron Forge. Filesystem, playback, storage, and platform integrations will be added behind the preload/main-process boundary.
