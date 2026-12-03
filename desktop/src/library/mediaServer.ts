import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { parseByteRange } from './mediaRange';

export async function serveMedia(request: Request): Promise<Response> {
  const filePath = new URL(request.url).searchParams.get('path');
  if (!filePath) return new Response('Missing media path.', { status: 400 });
  try {
    const size = (await stat(filePath)).size;
    const requestedRange = parseByteRange(request.headers.get('range'), size);
    if (requestedRange === 'invalid') return new Response('Requested range is not satisfiable.', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const range = requestedRange ?? { start: 0, end: size - 1 };
    const stream = createReadStream(filePath, { start: range.start, end: range.end });
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Content-Length': String(range.end - range.start + 1),
      'Content-Type': 'audio/mpeg',
    });
    if (requestedRange) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    return new Response(Readable.toWeb(stream) as unknown as BodyInit, { status: requestedRange ? 206 : 200, headers });
  } catch {
    return new Response('Media file could not be opened.', { status: 404 });
  }
}
