// Runs the storage against a real PostgreSQL. GIMBLE_POSTGRES_URL names a database the test may make a table in.
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { Entry } from '@gimble/server/app';
import { storageChecks } from '@gimble/server/testkit';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTable, postgresStorage } from '../../src/index.js';

const connectionString = process.env['GIMBLE_POSTGRES_URL'];
if (connectionString === undefined) throw new Error('Set GIMBLE_POSTGRES_URL to the address of a test database.');
const table = `gimble_test_${randomUUID().replaceAll('-', '')}`;
const [pool, otherPool] = [new Pool({ connectionString }), new Pool({ connectionString })];
const [storage, other] = [postgresStorage({ pool, table }), postgresStorage({ pool: otherPool, table })];

beforeAll(async () => pool.query(createTable(table)));
afterAll(async () => {
  await pool.query(`DROP TABLE ${table}`);
  await Promise.all([pool.end(), otherPool.end()]);
});

const entryOf = (): Entry => ({
  collection: 'connection',
  id: randomUUID(),
  owner: 'customer-1',
  value: '',
  dueAt: '2026-01-31T09:00:00.000Z',
});

describe('the storage', () => {
  it.each(storageChecks)('$name', async ({ run }) => run(storage));

  it('makes changes of two servers one at a time', async () => {
    const entry = entryOf();
    await storage.insert(entry);
    const work = async ({ value, dueAt }: Entry) => {
      await wait(5);
      return { value: `${value}x`, dueAt };
    };
    await Promise.all([storage, other, storage, other].map(async (one) => one.change(entry, work)));
    expect((await other.read(entry))?.value).toBe('xxxx');
  });

  it('saves nothing and rejects when the connection is lost during the work', async () => {
    const entry = entryOf();
    await storage.insert(entry);
    const holders = `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE state = 'idle in transaction' AND query LIKE $1`;
    const work = async ({ dueAt }: Entry) => {
      const ended = await otherPool.query(holders, [`%${table}%`]);
      expect(ended.rowCount).toBe(1);
      await wait(50);
      return { value: 'lost', dueAt };
    };
    await expect(storage.change(entry, work)).rejects.toThrow();
    expect(await storage.read(entry)).toEqual(entry);
    expect(await storage.change(entry, async () => undefined)).toBe(true);
  });
});
