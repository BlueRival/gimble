import { describe, expect, it } from 'vitest';
import type { CredentialStore, Storage } from '../../../src/index.js';
import { memoryStorage } from '../../../src/testkit/memory-storage.js';
import { storageChecks } from '../../../src/testkit/storage-checks.js';

/** Makes storages on one database. `fault` replaces functions of each. */
const maker = (fault: (store: CredentialStore) => Partial<CredentialStore> = () => ({})) => {
  const { storage } = memoryStorage();
  const store = storage.credentials();
  return (): Storage => ({ ...storage, credentials: () => ({ ...store, ...fault(store) }) });
};

const failed = async (fault: Parameters<typeof maker>[0]) => {
  const names: string[] = [];
  for (const { name, run } of storageChecks) await run(maker(fault)).catch(() => names.push(name));
  return names;
};

const claims = 'gives a record to one process until its update';
const runsOut = 'gives a record to another process when a hold runs out';
const due = 'gives the records that are due, the one that is due longest first';
const once = 'gives a record to one of many claims at once';
const updates = 'changes a record only when its version is the given one';
const oneWins = 'lets one of two updates at once win';

const faults: readonly (readonly [string, NonNullable<Parameters<typeof maker>[0]>, readonly string[]])[] = [
  [
    'cuts a long secret',
    (s) => ({ create: async (r) => s.create({ ...r, secret: r.secret.slice(0, 65_535) }) }),
    ['keeps a record as it was given'],
  ],
  [
    'says nothing of an id that is taken',
    (s) => ({ create: async (r) => s.create(r).catch(() => undefined) }),
    ['adds an id once'],
  ],
  ['deletes and says nothing', (s) => ({ delete: async (id) => (await s.delete(id), true) }), ['deletes a record']],
  [
    'does not look at the version',
    (s) => ({ update: async (id, _, changes) => s.update(id, (await s.get(id))?.version ?? 0, changes) }),
    [updates, runsOut],
  ],
  [
    'looks at the version before it writes, and not while it writes',
    (s) => ({
      update: async (id, version, changes) => {
        if ((await s.get(id))?.version !== version) return false;
        return (await s.update(id, version, changes)) || s.update(id, version + 1, changes);
      },
    }),
    [oneWins],
  ],
  [
    'gives a record that is held',
    (s) => ({ claim: async (id, hold) => (await s.claim(id, hold)) ?? s.get(id) }),
    [claims, once],
  ],
  [
    'keeps a hold for ever',
    (s) => ({ claim: async (id, hold) => s.claim(id, { ...hold, holdUntil: '9999-01-01T00:00:00.000Z' }) }),
    [runsOut],
  ],
  ['gives more than the limit', (s) => ({ claimDue: async (query) => s.claimDue({ ...query, limit: 1000 }) }), [due]],
  ['gives the last one first', (s) => ({ claimDue: async (query) => (await s.claimDue(query)).toReversed() }), [due]],
  ['finds nothing that is due', () => ({ claimDue: async () => Promise.resolve([]) }), [due, once]],
];

describe('storageChecks', () => {
  it.each(storageChecks)('pass a correct storage: $name', async ({ run }) => {
    await expect(run(maker())).resolves.toBeUndefined();
  });

  it.each(faults)('refuse a storage that %s', async (_, fault, names) => {
    expect(await failed(fault)).toEqual(names);
  });

  it('refuse a storage that forgets everything when it stops', async () => {
    const names: string[] = [];
    const forgets = () => memoryStorage().storage;
    for (const { name, run } of storageChecks) await run(forgets).catch(() => names.push(name));
    expect(names).toContain('keeps the records when it is stopped and started again');
  });
});
