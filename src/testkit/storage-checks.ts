import { randomUUID } from 'node:crypto';
import type { Credential, CredentialStore, Hold, Storage } from '../index.js';

/** One rule that every storage keeps. `run` rejects with what is wrong. */
export interface StorageCheck {
  readonly name: string;
  /** `make` makes a storage that is not started. Every one it makes uses the same database, as two processes do. */
  readonly run: (make: () => Storage) => Promise<void>;
}

const later = '2026-01-31T09:00:00.000Z';
// Long ago, so that no other record of the database is due.
const [first, second, third] = ['1970-01-01T00:00:00.001Z', '1970-01-01T00:00:00.002Z', '1970-01-01T00:00:00.003Z'];
const hold: Hold = { now: third, holdUntil: '1970-01-01T00:01:00.003Z' };
const afterHold: Hold = { now: hold.holdUntil, holdUntil: '1970-01-01T00:02:00.003Z' };

type NewCredential = Omit<Credential, 'version'>;

/** A record that no other test has, so the checks can run on a database that holds others. */
const recordOf = (changes: Partial<NewCredential> = {}): NewCredential => ({
  id: randomUUID(),
  type: 'example-crm',
  secret: 'first',
  options: { version: 'v1' },
  dueAt: later,
  ...changes,
});

function must(holds: boolean, otherwise: string): asserts holds {
  if (!holds) throw new Error(otherwise);
}

const textOf = (record: Credential | undefined) =>
  record === undefined
    ? 'nothing'
    : JSON.stringify([record.id, record.type, record.secret, record.options, record.dueAt, record.version]);
const same = (one: Credential | undefined, other: Credential) => textOf(one) === textOf(other);

async function added(store: CredentialStore, changes: Partial<NewCredential> = {}): Promise<Credential> {
  const record = recordOf(changes);
  await store.create(record);
  return { ...record, version: 1 };
}

async function keepsRecords(store: CredentialStore) {
  const options = { version: 'v1', note: 'Caf\u00e9 \u{1f600}', nested: { list: [1, true, null] } };
  const record = await added(store, { secret: 'x'.repeat(200_000), options });
  must(same(await store.get(record.id), record), 'get did not give what create added, a secret of 200,000 characters.');
  const quiet = await added(store, { dueAt: null });
  must(same(await store.get(quiet.id), quiet), 'get did not give null for a dueAt that is null.');
  must((await store.get(randomUUID())) === undefined, 'get gave something for an id that is not there.');
}

async function createsOnce(store: CredentialStore) {
  const record = await added(store);
  const isRefused = await store.create(recordOf({ id: record.id, secret: 'second' })).then(
    () => false,
    () => true,
  );
  must(isRefused, 'create did not fail for an id that is taken.');
  must(same(await store.get(record.id), record), 'create changed the record that had the id.');
}

async function updates(store: CredentialStore) {
  const record = await added(store);
  must(await store.update(record.id, 1, { secret: 'second' }), 'update gave false for the version that is stored.');
  const changed = { ...record, secret: 'second', version: 2 };
  must(same(await store.get(record.id), changed), 'update did not change only the secret, and the version by one.');
  must(!(await store.update(record.id, 1, { secret: 'third' })), 'update gave true for an earlier version.');
  must(same(await store.get(record.id), changed), 'update changed a record whose version is another one.');
  must(await store.update(record.id, 2, { dueAt: null, options: {} }), 'update gave false for the version 2.');
  const last = { ...changed, dueAt: null, options: {}, version: 3 };
  must(same(await store.get(record.id), last), 'update did not change dueAt to null and the options.');
  must(!(await store.update(randomUUID(), 1, { secret: 'x' })), 'update gave true for an id that is not there.');
}

async function deletes(store: CredentialStore) {
  const [record, other] = [await added(store), await added(store)];
  must(await store.delete(record.id), 'delete gave false for a record that is there.');
  must((await store.get(record.id)) === undefined, 'get gave a record that was deleted.');
  must(!(await store.delete(record.id)), 'delete gave true for a record that is not there.');
  must(same(await store.get(other.id), other), 'delete changed another record.');
}

async function claims(store: CredentialStore) {
  const record = await added(store);
  const mine = await store.claim(record.id, hold);
  must(same(mine, { ...record, version: 2 }), 'claim did not give the record with its version one higher.');
  must((await store.claim(record.id, hold)) === undefined, 'claim gave a record that is held.');
  must(same(await store.get(record.id), { ...record, version: 2 }), 'get did not give a record that is held.');
  must(await store.update(record.id, 2, {}), 'update gave false to the one that holds the record.');
  must((await store.claim(record.id, hold)) !== undefined, 'claim gave nothing after an update ended the hold.');
  must((await store.claim(randomUUID(), hold)) === undefined, 'claim gave something for an id that is not there.');
}

async function endsHolds(store: CredentialStore) {
  const record = await added(store, { dueAt: first });
  await store.claim(record.id, hold);
  const next = await store.claim(record.id, afterHold);
  must(next?.version === 3, 'claim did not give a record at the moment its hold ran out.');
  must(!(await store.update(record.id, 2, { secret: 'late' })), 'update gave true to one whose hold ran out.');
  must((await store.get(record.id))?.secret === 'first', 'update let one whose hold ran out change the record.');
  await store.delete(record.id);
}

async function claimsDue(store: CredentialStore) {
  const own = [
    await added(store, { dueAt: third }),
    await added(store, { dueAt: second }),
    await added(store, { dueAt: first }),
  ];
  const [last, middle, earliest] = own.map(({ id }) => id);
  const never = await added(store, { dueAt: null });
  const held = await added(store, { dueAt: first });
  await store.claim(held.id, hold);
  const one = await store.claimDue({ ...hold, limit: 1 });
  must(one.length === 1, 'claimDue did not keep to its limit.');
  const taken = [...one, ...(await store.claimDue({ ...hold, limit: 1000 }))];
  const mine = taken.filter(({ id }) => own.some((record) => record.id === id));
  must(
    mine.map(({ id }) => id).join() === [earliest, middle, last].join(),
    'claimDue did not give each record that is due once, the one that is due longest first.',
  );
  must(mine[0]?.version === 2, 'claimDue did not make the version one higher.');
  must(!taken.some(({ id }) => id === never.id), 'claimDue gave a record whose dueAt is null.');
  must(!taken.some(({ id }) => id === held.id), 'claimDue gave a record that is held.');
  for (const { id } of [...own, never, held]) await store.delete(id);
}

const processes = 8;

async function claimsOnce(store: CredentialStore, other: CredentialStore) {
  const stores = Array.from({ length: processes }, (_, index) => (index % 2 === 0 ? store : other));
  const single = await added(store);
  const winners = await Promise.all(stores.map(async (each) => each.claim(single.id, hold)));
  must(winners.filter((one) => one !== undefined).length === 1, 'Claims at once did not give a record to exactly one.');
  const own: string[] = [];
  for (let made = 0; made < 40; made += 1) own.push((await added(store, { dueAt: first })).id);
  const taken = await Promise.all(
    stores.map(async (each) => {
      const mine: string[] = [];
      // Another one can be at work on what is left, so an empty answer is no proof that nothing is due.
      for (let turn = 0; turn < 20; turn += 1) {
        mine.push(...(await each.claimDue({ ...hold, limit: 5 })).map(({ id }) => id));
      }
      return mine;
    }),
  );
  const times = own.map((id) => taken.flat().filter((other) => other === id).length);
  must(!times.some((count) => count > 1), 'Two calls of claimDue at once gave the same record.');
  must(!times.includes(0), 'Calls of claimDue at once left out a record that was due.');
  for (const id of [...own, single.id]) await store.delete(id);
}

async function updatesOnce(store: CredentialStore, other: CredentialStore) {
  const { id } = await added(store);
  const both = [store.update(id, 1, { secret: 'one' }), other.update(id, 1, { secret: 'other' })];
  const done = await Promise.all(both);
  must(done.filter(Boolean).length === 1, 'Two updates of the same version at once did not give true to exactly one.');
}

/** Runs a rule with two storages of one database, as two processes that start at the same moment. */
const between =
  (rule: (store: CredentialStore, other: CredentialStore) => Promise<void>): StorageCheck['run'] =>
  async (make) => {
    const [one, other] = [make(), make()];
    const stores = [one.credentials(), other.credentials()] as const;
    await Promise.all([one.start(), other.start()]);
    try {
      await rule(...stores);
    } finally {
      await Promise.all([one.stop(), other.stop()]);
    }
  };

async function keepsAfterStop(make: () => Storage) {
  const before = make();
  await before.start();
  const record = await added(before.credentials());
  await before.stop();
  const after = make();
  await after.start();
  const found = await after.credentials().get(record.id);
  await after.stop();
  must(same(found, record), 'A record was not the same after the storage was stopped and another one started.');
}

/**
 * The rules of `Storage`, each with a check to run in a test of its own. They cannot check a connection to the database
 * that is lost: a package for a database tests that itself.
 */
export const storageChecks: readonly StorageCheck[] = [
  { name: 'keeps a record as it was given', run: between(keepsRecords) },
  { name: 'adds an id once', run: between(createsOnce) },
  { name: 'changes a record only when its version is the given one', run: between(updates) },
  { name: 'deletes a record', run: between(deletes) },
  { name: 'gives a record to one process until its update', run: between(claims) },
  { name: 'gives a record to another process when a hold runs out', run: between(endsHolds) },
  { name: 'gives the records that are due, the one that is due longest first', run: between(claimsDue) },
  { name: 'gives a record to one of many claims at once', run: between(claimsOnce) },
  { name: 'lets one of two updates at once win', run: between(updatesOnce) },
  { name: 'keeps the records when it is stopped and started again', run: keepsAfterStop },
];
