import type { DesktopAppState } from '../library/types';

type SaveBridge = {
  saveState: (state: Partial<DesktopAppState>) => Promise<void>;
  saveStatePatch?: (changes: Partial<DesktopAppState>) => Promise<void>;
};

// A renderer hot reload can run against an older, still-running main process.
// Old handlers replace the whole state and must receive a complete snapshot.
export function saveThroughBridge(bridge: SaveBridge, snapshot: DesktopAppState, changes: Partial<DesktopAppState>) {
  return bridge.saveStatePatch ? bridge.saveStatePatch(changes) : bridge.saveState(snapshot);
}
