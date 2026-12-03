export type DesktopPlatformDefaults = {
  musicFolder: string;
  wrappedFolder: string;
};

export const WINDOWS_MASTER_FOLDER = 'E:\\music';
export const WINDOWS_WRAPPED_FOLDER = 'E:\\music\\wrapped data';

export function platformDefaults(platform: string, disabled = false): DesktopPlatformDefaults | null {
  if (platform !== 'win32' || disabled) return null;
  return { musicFolder: WINDOWS_MASTER_FOLDER, wrappedFolder: WINDOWS_WRAPPED_FOLDER };
}
