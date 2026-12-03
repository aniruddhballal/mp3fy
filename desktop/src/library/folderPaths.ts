function normalizePath(value: string): string {
  // Only Windows paths use backslash separators and case-insensitive matching.
  // On Linux both case and literal backslashes can distinguish real folders.
  const windowsPath = /^(?:[a-z]:[\\/]|\\\\)/i.test(value);
  return (windowsPath ? value.replace(/\\/g, '/').toLowerCase() : value).replace(/\/+$/, '');
}

export function isTrackInFolder(trackPath: string, folderPath: string): boolean {
  const track = normalizePath(trackPath);
  const folder = normalizePath(folderPath);
  return track === folder || track.startsWith(`${folder}/`);
}

export function folderDisplayName(folderPath: string): string {
  const normalized = normalizePathSeparators(folderPath).replace(/\/+$/, '');
  return normalized.split('/').pop() || folderPath;
}

function normalizePathSeparators(value: string): string {
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(value) ? value.replace(/\\/g, '/') : value;
}
