import { EventEmitter } from 'node:events';
import type { Entry, EntryContent } from '@gimble/server/app';
import { UsageError } from '@gimble/server';
import { describe, expect, it, vi } from 'vitest';
import { createTable, postgresStorage } from '../../src/index.js';

const key = { collection: 'connection', id: 'c-1' } as const;
const row: Entry = { ...key, owner: 'customer-1', value: 'v', dueAt: '2026-01-31T09:00:00.000Z' };

/** A pool with one connection. It answers a SELECT with `rows`, and fails the statement that starts with `broken`. */
function poolOf(rows: readonly Entry[], broken?: string) {
  const sent: string[] = [];
  const query = vi.fn(async (sql: string) => {
    const [verb = ''] = sql.split(' ');
    sent.push(verb);
    if (verb === broken) throw new Error(`${verb} failed.`);
    return { rows: verb === 'SELECT' || verb === 'INSERT' ? rows : [] };
  });
  const release = vi.fn();
  const client = Object.assign(new EventEmitter(), { query, release });
  const pool = { query, connect: async () => client };
  return { pool, client, query, release, sent };
}

describe('postgresStorage', () => {
  it('changes an entry in one transaction and gives the connection back', async () => {
    const { pool, sent, release, client } = poolOf([row]);
    const next: EntryContent = { value: 'w', dueAt: row.dueAt };
    expect(await postgresStorage({ pool }).change(key, async () => next)).toBe(true);
    expect(sent).toEqual(['BEGIN', 'SELECT', 'UPDATE', 'COMMIT']);
    expect(release).toHaveBeenCalledExactlyOnceWith(false);
    expect(client.listenerCount('error')).toBe(0);
  });

  it.each(['BEGIN', 'SELECT', 'DELETE', 'COMMIT'])('rejects and drops the connection when %s fails', async (verb) => {
    const { pool, release } = poolOf([row], verb);
    await expect(postgresStorage({ pool }).change(key, async () => undefined)).rejects.toThrow(`${verb} failed.`);
    expect(release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('survives a connection that is lost while the work runs', async () => {
    const { pool, client } = poolOf([row], 'DELETE');
    const work = async () => {
      client.emit('error', new Error('The server closed the connection.'));
      return undefined;
    };
    await expect(postgresStorage({ pool }).change(key, work)).rejects.toThrow('DELETE failed.');
  });

  it('gives what the database has', async () => {
    const storage = postgresStorage({ pool: poolOf([row]).pool });
    const { collection, owner } = { ...key, owner: 'customer-1' };
    expect(await storage.read(key)).toEqual(row);
    expect(await storage.insert(row)).toBe(true);
    expect(await storage.list({ collection, owner, limit: 1 })).toEqual([row]);
    expect(await storage.due({ collection, before: '2027', limit: 1 })).toEqual([row]);
    const empty = postgresStorage({ pool: poolOf([]).pool });
    expect(await empty.change(key, async () => undefined)).toBe(false);
  });

  it('uses the table it is given, and refuses a name that could be SQL', async () => {
    const { pool, query } = poolOf([row]);
    await postgresStorage({ pool, table: 'crm.links' }).read(key);
    expect(query.mock.calls[0]?.[0]).toContain('FROM "crm"."links" WHERE');
    expect(createTable()).toContain('CREATE TABLE "crm_entries" (');
    for (const table of ['a"; DROP TABLE b', 'A', 'a.b.c', '']) {
      expect(() => postgresStorage({ pool, table })).toThrow(UsageError);
    }
  });
});
