import {
  counterKey,
  validateCounters,
  type Counter,
  type Counters,
  type RemoteState,
} from '../../shared/cloud-sync/protocol';
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
export type Environment = {
  DB: Database;
  SYNC_ACCESS_KEY: string;
  SYNC_SECONDARY_ACCESS_KEY?: string;
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
async function authorized(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 32) return false;
  const value = request.headers.get('Authorization') ?? '';
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const a = await hash(value),
    b = await hash(`Bearer ${secret}`);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
const device = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(value);
export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    const access = await Promise.all([
      authorized(request, env.SYNC_ACCESS_KEY),
      authorized(request, env.SYNC_SECONDARY_ACCESS_KEY),
    ]);
    if (!access.some(Boolean))
      return json({ error: 'Unauthorized' }, 401);
    try {
      const path = new URL(request.url).pathname;
      const meta = await env.DB.prepare('SELECT * FROM sync_meta WHERE id=1').first<{
        owner: string;
        expected_rows: number;
        ready: number;
        revision: number;
      }>();
      if (request.method === 'GET' && path === '/v1/state') {
        const etag = `"${meta?.owner ?? 'empty'}:${meta?.revision ?? 0}:${meta?.ready ?? 0}"`;
        if (request.headers.get('If-None-Match') === etag)
          return new Response(null, {
            status: 304,
            headers: { ETag: etag, 'Cache-Control': 'no-store' },
          });
        const previous = request.headers.get('If-None-Match')?.match(/^"([a-zA-Z0-9-]+):(\d+):1"$/);
        const since =
          previous && previous[1] === meta?.owner && Number(previous[2]) <= meta.revision
            ? Number(previous[2])
            : undefined;
        const state: RemoteState = {
          version: 1,
          ready: !!meta?.ready,
          seedOwner: meta?.owner,
          baseline: {},
          androidAnchor: {},
          devices: {},
        };
        if (meta?.ready) {
          const { results } = await env.DB.prepare(
            'SELECT scope,counter_key,seconds,plays,metadata FROM sync_counters' +
              (since !== undefined ? ' WHERE revision > ?' : '') +
              ' ORDER BY scope,counter_key',
          )
            .bind(...(since !== undefined ? [since] : []))
            .all<{
              scope: string;
              counter_key: string;
              seconds: number;
              plays: number;
              metadata: string;
            }>();
          for (const row of results) {
            const doc: Counters =
              row.scope === 'baseline'
                ? state.baseline
                : row.scope === 'android-anchor'
                  ? state.androidAnchor
                  : (state.devices[row.scope] ??= {});
            doc[row.counter_key] = {
              seconds: row.seconds,
              plays: row.plays,
              meta: JSON.parse(row.metadata),
            };
          }
        }
        return Response.json(
          { ...state, ...(since !== undefined ? { delta: true } : {}) },
          { headers: { ETag: etag, 'Cache-Control': 'no-store' } },
        );
      }
      if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
      if (Number(request.headers.get('content-length') ?? 0) > 1500000)
        return json({ error: 'Payload too large' }, 413);
      const text = await request.text();
      if (text.length > 1500000) return json({ error: 'Payload too large' }, 413);
      const body = JSON.parse(text);
      if (!device(body.deviceId)) return json({ error: 'Invalid device ID' }, 400);
      if (path === '/v1/seed') {
        if (!Number.isInteger(body.count) || body.count < 0 || body.count > 50000)
          return json({ error: 'Invalid baseline size' }, 400);
        await env.DB.prepare(
          'INSERT OR IGNORE INTO sync_meta(id,owner,expected_rows,ready) VALUES(1,?,?,0)',
        )
          .bind(body.deviceId, body.count)
          .run();
        const saved = await env.DB.prepare('SELECT * FROM sync_meta WHERE id=1').first<{
          owner: string;
          expected_rows: number;
          ready: number;
          revision: number;
        }>();
        return saved &&
          saved.owner === body.deviceId &&
          !saved.ready &&
          saved.expected_rows === body.count
          ? json({ ok: true })
          : json({ error: 'Baseline already exists' }, 409);
      }
      if (path === '/v1/seed/complete') {
        if (!meta || meta.owner !== body.deviceId || meta.ready)
          return json({ error: 'Baseline is not writable' }, 409);
        const count = await env.DB.prepare(
          "SELECT COUNT(*) AS count FROM sync_counters WHERE scope IN ('baseline','android-anchor')",
        ).first<{ count: number }>();
        if (count?.count !== meta.expected_rows) return json({ error: 'Incomplete baseline' }, 409);
        await env.DB.prepare(
          'UPDATE sync_meta SET ready=1,revision=revision+1 WHERE id=1 AND owner=?',
        )
          .bind(body.deviceId)
          .run();
        return json({ ok: true });
      }
      if (path !== '/v1/seed/chunk' && path !== '/v1/counters')
        return json({ error: 'Not found' }, 404);
      const seeding = path === '/v1/seed/chunk';
      if (!meta || (seeding ? meta.ready || meta.owner !== body.deviceId : !meta.ready))
        return json({ error: 'Baseline not ready or not writable' }, 409);
      if (!Array.isArray(body.rows) || body.rows.length > 200)
        return json({ error: 'Invalid batch size' }, 400);
      for (const row of body.rows) {
        validateCounters({ [row.key]: row.value }, 1);
        if (seeding && !['baseline', 'android-anchor'].includes(row.scope))
          throw new Error('Invalid scope');
      }
      // 20 rows x 5 parameters stays within D1's 100-bind-parameter limit.
      const statements: Statement[] = [];
      for (let i = 0; i < body.rows.length; i += 20) {
        const rows = body.rows.slice(i, i + 20);
        const sql = `INSERT INTO sync_counters(scope,counter_key,seconds,plays,metadata,revision) VALUES ${rows.map(() => '(?,?,?,?,?,(SELECT revision+1 FROM sync_meta WHERE id=1))').join(',')} ON CONFLICT(scope,counter_key) DO UPDATE SET seconds=MAX(seconds,excluded.seconds),plays=MAX(plays,excluded.plays),metadata=excluded.metadata,revision=excluded.revision`;
        statements.push(
          env.DB.prepare(sql).bind(
            ...rows.flatMap((row: { scope?: string; key: string; value: Counter }) => [
              seeding ? row.scope : body.deviceId,
              row.key,
              row.value.seconds,
              row.value.plays,
              JSON.stringify(row.value.meta),
            ]),
          ),
        );
      }
      if (statements.length)
        await env.DB.batch([
          ...statements,
          env.DB.prepare('UPDATE sync_meta SET revision=revision+1 WHERE id=1'),
        ]);
      return json({ ok: true });
    } catch {
      return json({ error: 'Invalid request or unavailable database' }, 400);
    }
  },
};
