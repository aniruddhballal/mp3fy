import { nativeImage } from 'electron';

export function thumbnail(bytes: Uint8Array, format: string): string | null {
  try {
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) return null;
    const size = image.getSize();
    const scale = Math.min(1, 384 / Math.max(size.width, size.height));
    const resized = scale < 1 ? image.resize({ width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)), quality: 'good' }) : image;
    const png = format.includes('png');
    return `data:image/${png ? 'png' : 'jpeg'};base64,${(png ? resized.toPNG() : resized.toJPEG(85)).toString('base64')}`;
  } catch { return null; }
}
