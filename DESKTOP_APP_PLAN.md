# mp3fy Desktop App

mp3fy should become a **cross-platform desktop app** in addition to the existing Android app.

## Target platforms

- Windows — required
- Ubuntu/Linux - required
- macOS - optional, if practical

## Product direction

The desktop app should provide the same experience and feature set as the Android app wherever possible, ideally with exact feature parity. It should remain a local MP3 player and preserve the existing app's behavior and data expectations.

The desktop version will have a separate implementation/code path from the Android app. Desktop-specific files and integrations should be maintained separately rather than treating the Android implementation as the desktop implementation.
