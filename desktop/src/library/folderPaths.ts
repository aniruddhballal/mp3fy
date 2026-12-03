function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLocaleLowerCase();
}

export function isTrackInFolder(trackPath: string, folderPath: string): boolean {
  const track = normalizePath(trackPath);
  const folder = normalizePath(folderPath);
  return track === folder || track.startsWith(`${folder}/`);
}

export function folderDisplayName(folderPath: string): string {
  const normalized = folderPath.replace(/\\/g, '/').replace(/\/+$/, '');
  return normalized.split('/').pop() || folderPath;
}
