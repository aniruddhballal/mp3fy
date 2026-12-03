import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DesktopTrack } from './types';

function titleFromFilename(filename: string) {
  return filename.replace(/\.mp3$/i, '');
}

async function collectMp3Files(directoryPath: string, tracks: DesktopTrack[]) {
  const entries = await readdir(directoryPath, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      await collectMp3Files(entryPath, tracks);
      continue;
    }
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.mp3')) continue;

    tracks.push({
      path: entryPath,
      title: titleFromFilename(entry.name),
      uri: pathToFileURL(entryPath).toString(),
    });
  }
}

export async function scanFolder(folderPath: string): Promise<DesktopTrack[]> {
  const tracks: DesktopTrack[] = [];
  await collectMp3Files(folderPath, tracks);
  return tracks.sort((a, b) => a.title.localeCompare(b.title));
}
