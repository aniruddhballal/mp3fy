import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { type Database, type Statement } from '../src/worker';
import { SyncClient } from '../../shared/cloud-sync/client';
import {
  counterKey,
  type Counters,
  type LocalSyncState,
  aggregate,
} from '../../shared/cloud-sync/protocol';
export const key = 'local-test-only-not-a-real-secret-0123456789abcdef';
export function setup(secondaryKey?: string) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations.sql', import.meta.url), 'utf8'));
  class Prepared implements Statement {
    constructor(
      private sql: string,
      private values: unknown[] = [],
    ) {
      assert.ok(values.length <= 100);
    }
    bind(...values: unknown[]) {
      return new Prepared(this.sql, values);
    }
    async first<T>() {
      return (db.prepare(this.sql).get(...(this.values as any[])) ?? null) as T | null;
    }
    async all<T>() {
      return { results: db.prepare(this.sql).all(...(this.values as any[])) as T[] };
    }
    execute() {
      return db.prepare(this.sql).run(...(this.values as any[]));
    }
    async run() {
      return this.execute();
    }
  }
  const adapter: Database = {
    prepare: (sql) => new Prepared(sql),
    batch: async (statements) => {
      db.exec('BEGIN');
      try {
        for (const statement of statements) (statement as Prepared).execute();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const request = (async (input: any, init: any) =>
    worker.fetch(new Request(String(input), init), {
      DB: adapter,
      SYNC_ACCESS_KEY: key,
      ...{ SYNC_SECONDARY_ACCESS_KEY: secondaryKey },
    })) as typeof fetch;
  return { db, request, client: new SyncClient({ url: 'https://test.invalid', key }, request) };
}
export function counters(seconds: number, plays = 1): Counters {
  const meta = {
    kind: 'track' as const,
    period: 'all',
    id: 'file:song.mp3',
    name: 'Song',
    fileName: 'song.mp3',
    artist: 'Artist',
  };
  return { [counterKey(meta)]: { seconds, plays, meta } };
}
export const local = (id: string): LocalSyncState => ({
  version: 1,
  deviceId: id,
  own: {},
  materialized: {},
  linked: false,
});
