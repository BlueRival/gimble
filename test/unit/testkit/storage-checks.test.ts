import { describe, expect, it } from 'vitest';
import type { Entry, Storage } from '../../../src/server.js';
import { storageChecks } from '../../../src/testkit/storage-checks.js';
import { memoryStorage } from '../../support/memory-storage.js';

const failed = async (storage: Storage) => {
  const names: string[] = [];
  for (const { name, run } of storageChecks) await run(storage).catch(() => names.push(name));
  return names;
};

const exact = 'tells groups and ids apart that differ in case, accents or spaces';

describe('storageChecks', () => {
  it.each(storageChecks)('pass a correct storage: $name', async ({ run }) => {
    await expect(run(memoryStorage().storage)).resolves.toBeUndefined();
  });

  it('refuse a storage without a lock', async () => {
    expect(await failed(memoryStorage({ locks: false }).storage)).toEqual(['makes changes of one entry one at a time']);
  });

  it('refuse a storage that tries the work again, and one that overwrites', async () => {
    const { storage } = memoryStorage();
    const again: Storage = {
      ...storage,
      change: async (key, work) => storage.change(key, work).catch(async () => storage.change(key, work)),
    };
    expect(await failed(again)).toEqual(['keeps the entry, and does not try again, when the work fails']);
    const { storage: other } = memoryStorage();
    const overwrites: Storage = {
      ...other,
      insert: async (entry) => {
        if (await other.insert(entry)) return true;
        return other.change(entry, async () => Promise.resolve(entry));
      },
    };
    expect(await failed(overwrites)).toEqual(['adds an entry once, and gives it back as it was']);
  });

  it('refuse a storage that only reads what is due', async () => {
    const { rows, storage } = memoryStorage();
    const reads: Storage = {
      ...storage,
      claim: async ({ before }) => Promise.resolve([...rows.values()].filter(({ dueAt }) => dueAt < before)),
    };
    expect(await failed(reads)).toEqual([
      'claims the entries that are due, the earliest first',
      'gives an entry to one of many claims at once',
      'claims around an entry that is being changed',
    ]);
  });

  it.each([
    ['case', (text: string) => text.toLowerCase()],
    ['accents', (text: string) => text.normalize('NFD').replaceAll(/\p{M}/gu, '')],
    ['spaces at the end', (text: string) => text.trimEnd()],
  ])('refuse a storage whose search does not see %s', async (_, seen) => {
    const { storage } = memoryStorage();
    const all = { group: undefined, after: '', limit: 1_000_000 };
    const loose: Storage = {
      ...storage,
      list: async ({ limit, ...query }) =>
        (await storage.list({ ...query, ...all })).filter(({ group }) => seen(group) === seen(query.group ?? group)),
    };
    expect(await failed(loose)).toContain(exact);
  });

  it('refuse a storage that cuts a long group', async () => {
    const { storage } = memoryStorage();
    const cuts = {
      ...storage,
      insert: async (entry: Entry) => storage.insert({ ...entry, group: entry.group.slice(0, 200) }),
    };
    expect(await failed(cuts)).toEqual([exact]);
  });

  it('refuse a storage that runs the work for an entry that does not exist', async () => {
    const { storage } = memoryStorage();
    const invents: Storage = {
      ...storage,
      change: async (key, work) => {
        if (await storage.change(key, work)) return true;
        const content = await work({ ...key, group: '', value: '', dueAt: '' });
        return content !== undefined && storage.insert({ ...key, group: '', ...content });
      },
    };
    expect(await failed(invents)).toEqual(['changes nothing when there is no entry']);
  });
});
