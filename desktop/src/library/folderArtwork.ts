import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const preferredNames = ['folder', 'cover', 'artwork', 'albumart', 'album-art', 'thumbnail', 'image'];
const extensions = new Map([['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]);

export async function loadFolderArtwork(folderPath: string, resize?: (bytes: Uint8Array, format: string) => string | null): Promise<string | null> {
  try {
    const entries = (await readdir(folderPath, { withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => extensions.has(path.extname(name).slice(1).toLocaleLowerCase()));
    const selected = entries.sort((a, b) => {
      const aName = path.basename(a, path.extname(a)).toLocaleLowerCase();
      const bName = path.basename(b, path.extname(b)).toLocaleLowerCase();
      const aRank = preferredNames.indexOf(aName);
      const bRank = preferredNames.indexOf(bName);
      return (aRank < 0 ? preferredNames.length : aRank) - (bRank < 0 ? preferredNames.length : bRank) || a.localeCompare(b);
    })[0];
    if (!selected) return null;
    const extension = path.extname(selected).slice(1).toLocaleLowerCase();
    const bytes = await readFile(path.join(folderPath, selected));
    const format = extensions.get(extension)!;
    return resize ? resize(bytes, format) : `data:${format};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}
