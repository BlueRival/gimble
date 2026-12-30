import { describe, expect, it } from 'vitest';
import type { CredentialStore } from '../../../src/contract/storage.js';
import { createRecords } from '../../../src/core/records.js';
import { createVault } from '../../../src/core/vault.js';
import { createEnvironment } from '../../../src/runtime/environment.js';
import { memoryStorage } from '../../../src/testkit/memory-storage.js';
import { oauthConnection } from '../../samples/connections.js';
import { fakeClock } from '@gimble/core/testkit';
import { mockLogger } from '../../support/mock-logger.js';

const place = { id: '0197a3c0-0000-7000-8000-000000000001', type: 'acme-crm' };
const contents = { connection: oauthConnection() };
const encryptionKey = Buffer.alloc(32, 1).toString('base64');

/** One stored connection. `changes` replaces functions of its store. */
async function setUp(changes: (store: CredentialStore) => Partial<CredentialStore> = () => ({})) {
  const [clock, log, { rows, storage }] = [fakeClock(), mockLogger(), memoryStorage()];
  const store = storage.credentials();
  const env = createEnvironment({ clock, logger: log.logger });
  const records = createRecords({ env, vault: createVault(encryptionKey), store: { ...store, ...changes(store) } });
  await records.add(place, { contents, options: { version: 'v2' }, dueAt: null });
  const hold = { now: new Date(clock.now()).toISOString(), holdUntil: new Date(clock.now() + 60_000).toISOString() };
  return { clock, log, rows, store, records, hold };
}

const ended = { contents: { ...contents, ended: true as const } };

describe('a stored connection', () => {
  it('is found by its id and its connector only', async () => {
    const { records } = await setUp();
    expect(await records.find(place)).toEqual({ contents, options: { version: 'v2' } });
    expect(await records.find({ ...place, type: 'other-crm' })).toBeUndefined();
    await expect(records.read({ ...place, type: 'other-crm' })).rejects.toThrow('other-crm has no connection with');
  });

  it('is not looked for in the database with an id that is no UUID', async () => {
    const { records } = await setUp(() => ({ get: async () => Promise.reject(new Error('invalid input syntax')) }));
    expect(await records.find({ ...place, id: "1' or '1'='1" })).toBeUndefined();
  });

  it('is changed by one process while another one waits, longer each time', async () => {
    const { clock, records, store, hold } = await setUp();
    const mine = await store.claim(place.id, hold);
    const changed = records.change(place, async () => Promise.resolve(ended));
    for (const waitMs of [50, 100, 200]) {
      await clock.whenSleeping(waitMs);
      clock.advance(waitMs);
    }
    await clock.whenSleeping(400);
    await store.update(place.id, mine?.version ?? 0, {});
    clock.advance(400);
    expect(await changed).toBe(true);
    expect(await records.read(place)).toMatchObject(ended);
  });

  it('is changed after a process that held it stopped, when its hold runs out', async () => {
    const { clock, records, store, hold } = await setUp();
    await store.claim(place.id, hold);
    const changed = records.change(place, async () => Promise.resolve(ended));
    await clock.whenSleeping(50);
    clock.advance(60_000);
    expect(await changed).toBe(true);
  });

  it('throws when others keep it for two minutes', async () => {
    const { clock, records } = await setUp(() => ({ claim: async () => Promise.resolve(undefined) }));
    const changed = records.change(place, async () => Promise.resolve(ended));
    await clock.whenSleeping(50);
    clock.advance(120_000);
    await expect(changed).rejects.toThrow('kept the connection "0197a3c0-0000-7000-8000-000000000001" for too long');
  });

  it('is changed again from what is stored when the hold ran out before the change was stored', async () => {
    const { records } = await setUp((store) => {
      let updates = 0;
      return {
        update: async (id, version, changes) => {
          updates += 1;
          // Another process took it over and let go of it again.
          if (updates === 1) await store.update(id, version, {});
          return store.update(id, version, changes);
        },
      };
    });
    let works = 0;
    const work = async () => {
      works += 1;
      return Promise.resolve(ended);
    };
    expect(await records.change(place, work)).toBe(true);
    expect(works).toBe(2);
    expect(await records.read(place)).toMatchObject(ended);
  });

  it('throws when the storage never keeps a change', async () => {
    const { records } = await setUp(({ get, update }) => ({
      update: async (id) => {
        await update(id, (await get(id))?.version ?? 0, {});
        return false;
      },
    }));
    await expect(records.change(place, async () => Promise.resolve(ended))).rejects.toThrow('did not keep a change');
  });

  it('is free again after work that failed, and is as it was', async () => {
    const { records } = await setUp();
    await expect(records.change(place, async () => Promise.reject(new Error('Broken')))).rejects.toThrow('Broken');
    expect(await records.change(place, async () => Promise.resolve({}))).toBe(true);
    expect(await records.read(place)).toMatchObject({ contents });
  });

  it('can be deleted by two processes at once, and only one of them ends its sign-in', async () => {
    const { records, clock, rows } = await setUp();
    const ending = Promise.withResolvers<undefined>();
    const ends: string[] = [];
    const first = records.remove(place, async () => {
      ends.push('first');
      await ending.promise;
    });
    const second = records.remove(place, async () => {
      ends.push('second');
      return Promise.resolve();
    });
    await clock.whenSleeping(50);
    ending.resolve(undefined);
    await first;
    clock.advance(50);
    await second;
    expect([ends, rows.size]).toEqual([['first'], 0]);
  });

  it('is not put off when it was deleted in the meantime', async () => {
    const { records, store, hold, rows } = await setUp();
    const held = await store.claim(place.id, hold);
    if (held === undefined) throw new Error('Another process has the record');
    await store.delete(place.id);
    await records.defer(held, hold.holdUntil);
    expect(rows.size).toBe(0);
  });

  it('gives false when it was deleted', async () => {
    const { records, store } = await setUp();
    await store.delete(place.id);
    expect(await records.change(place, async () => Promise.resolve(ended))).toBe(false);
  });
});
