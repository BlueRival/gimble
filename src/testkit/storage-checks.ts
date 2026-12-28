import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import type { Entry, Storage } from '../index.js';

/** One rule that every storage keeps. `run` rejects with what is wrong. */
export interface StorageCheck {
  readonly name: string;
  readonly run: (storage: Storage) => Promise<void>;
}

const early = '1970-01-01T00:00:00.000Z';
const later = '2026-01-31T09:00:00.000Z';

/** An entry that no other test has, so the checks can run on a database that holds others. */
const entryOf = (more: Partial<Entry> = {}): Entry => ({
  collection: 'connection',
  id: randomUUID(),
  group: randomUUID(),
  value: 'first',
  dueAt: later,
  ...more,
});

function must(holds: boolean, otherwise: string): void {
  if (!holds) throw new Error(otherwise);
}

const same = (a: Entry | undefined, b: Entry) =>
  a !== undefined &&
  [a.collection, a.id, a.group, a.value, a.dueAt].join('\n') ===
    [b.collection, b.id, b.group, b.value, b.dueAt].join('\n');

const has = (entries: readonly Entry[], { id }: Entry) => entries.some((entry) => entry.id === id);

/** An entry that is in the storage. */
async function added(storage: Storage, more: Partial<Entry> = {}): Promise<Entry> {
  const entry = entryOf(more);
  must(await storage.insert(entry), 'insert gave false for a new key.');
  return entry;
}

async function insertsOnce(storage: Storage) {
  const entry = await added(storage, { value: 'x'.repeat(100_000) });
  must(same(await storage.read(entry), entry), 'read did not give what insert added, a value of 100,000 characters.');
  must(!(await storage.insert({ ...entry, value: 'second' })), 'insert gave true for a key that is taken.');
  must(same(await storage.read(entry), entry), 'insert changed an entry whose key is taken.');
  must(await storage.insert({ ...entry, collection: 'setup' }), 'The same id in another collection counts as taken.');
}

async function changes(storage: Storage) {
  const entry = await added(storage);
  const next = { value: 'second', dueAt: early };
  let seen: Entry | undefined;
  const work = async (current: Entry) => {
    seen = current;
    return Promise.resolve(next);
  };
  must(await storage.change(entry, work), 'change gave false for an entry that exists.');
  must(same(seen, entry), 'change did not give the current entry to work.');
  must(same(await storage.read(entry), { ...entry, ...next }), 'read did not give what change saved.');
  must(await storage.change(entry, async () => Promise.resolve(undefined)), 'change gave false for a deletion.');
  must((await storage.read(entry)) === undefined, 'An entry is still there after work gave undefined.');
}

async function leavesMissingAlone(storage: Storage) {
  let ran = false;
  const work = async () => {
    ran = true;
    return Promise.resolve({ value: 'x', dueAt: later });
  };
  const entry = entryOf();
  must(!(await storage.change(entry, work)), 'change gave true for an entry that does not exist.');
  must(!ran, 'change ran work for an entry that does not exist.');
  must((await storage.read(entry)) === undefined, 'change made an entry that did not exist.');
}

async function keepsAfterError(storage: Storage) {
  const entry = await added(storage);
  const broken = new Error('Broken on purpose.');
  let runs = 0;
  const work = async () => {
    runs += 1;
    return Promise.reject(broken);
  };
  let given: Error | undefined;
  try {
    await storage.change(entry, work);
  } catch (error) {
    given = error instanceof Error ? error : undefined;
  }
  must(given === broken, 'change did not reject with the error of work.');
  must(runs === 1, `change ran work ${String(runs)} times after an error.`);
  must(same(await storage.read(entry), entry), 'change saved something although work failed.');
}

const writers = 5;

async function changesOneAtATime(storage: Storage) {
  const entry = await added(storage, { value: '' });
  const work = async ({ value }: Entry) => {
    // Long enough for the others to read the same value, when nothing holds them back.
    for (let turn = 0; turn < 20; turn += 1) await setImmediate();
    return { value: `${value}x`, dueAt: later };
  };
  await Promise.all(Array.from({ length: writers }, async () => storage.change(entry, work)));
  const kept = (await storage.read(entry))?.value.length ?? 0;
  must(kept === writers, `${String(writers)} changes at once kept ${String(kept)} of their results.`);
}

async function listsByGroup(storage: Storage) {
  const group = randomUUID();
  const [first, second, third] = [`a${randomUUID()}`, `b${randomUUID()}`, `c${randomUUID()}`] as const;
  for (const id of [third, second, first]) await added(storage, { id, group });
  await added(storage);
  await added(storage, { group, collection: 'setup' });
  const query = { collection: 'connection', group } as const;
  const start = await storage.list({ ...query, limit: 2 });
  must(start.map(({ id }) => id).join() === `${first},${second}`, 'list did not give the first two of a group by id.');
  const rest = await storage.list({ ...query, limit: 2, after: second });
  must(rest.map(({ id }) => id).join() === third, 'list did not give what comes after an id.');
  const beforeFirst = first.slice(0, -1);
  const all = await storage.list({ collection: 'connection', group: undefined, limit: 1, after: beforeFirst });
  must(all[0]?.id === first, 'list did not give the entries of all groups.');
}

/** Texts that a database may take for one another, and one of 255 characters, the longest group, in many bytes. */
const alike = ['acme', 'ACME', 'acm\u00e9', 'acme ', '\u4e00'.repeat(219)] as const;

async function tellsNamesApart(storage: Storage) {
  const start = randomUUID();
  const names = alike.map((name) => start + name);
  for (const id of names) {
    must(await storage.insert(entryOf({ id, group: id })), 'insert took an id for another that is only like it.');
  }
  for (const id of names) {
    const listed = await storage.list({ collection: 'connection', group: id, limit: names.length });
    must(listed.map((entry) => entry.id).join() === id, 'list gave entries of a group that is only like it.');
    const found = await storage.read({ collection: 'connection', id });
    must(found?.id === id && found.group === id, 'read gave an entry whose id is only like it.');
  }
}

const [before, until] = ['1970-01-01T00:00:00.003Z', '1970-01-02T00:00:00.000Z'] as const;
const due = { collection: 'connection', before, until } as const;
const forget = async () => Promise.resolve(undefined);

async function claimsDue(storage: Storage) {
  const last = await added(storage, { dueAt: before });
  const second = await added(storage, { dueAt: '1970-01-01T00:00:00.002Z' });
  const first = await added(storage, { dueAt: '1970-01-01T00:00:00.001Z' });
  const own = [first, second, last];
  await added(storage, { collection: 'setup', dueAt: early });
  const one = await storage.claim({ ...due, limit: 1 });
  must(one.length === 1, 'claim did not keep to its limit.');
  const mine = [...one, ...(await storage.claim({ ...due, limit: 1000 }))].filter((entry) => has(own, entry));
  must(
    mine.map(({ id }) => id).join() === [first.id, second.id].join(),
    'claim did not give the entries before a time, the earliest first.',
  );
  must(same(mine[0], { ...first, dueAt: until }), 'claim did not give an entry as it is afterwards.');
  must(same(await storage.read(first), { ...first, dueAt: until }), 'claim did not save the later time.');
  const again = await storage.claim({ ...due, limit: 1000 });
  must(!own.some((entry) => has(again, entry)), 'claim gave an entry a second time.');
  for (const entry of own) await storage.change(entry, forget);
}

const claimers = 8;

async function claimsOnce(storage: Storage) {
  const own: Entry[] = [];
  for (let made = 0; made < 40; made += 1) own.push(await added(storage, { dueAt: early }));
  const taken = await Promise.all(
    Array.from({ length: claimers }, async () => {
      const mine: string[] = [];
      // Another claimer can hold what is left, so an empty answer is no proof that nothing is due.
      for (let turn = 0; turn < 20; turn += 1)
        mine.push(...(await storage.claim({ ...due, limit: 5 })).map(({ id }) => id));
      return mine;
    }),
  );
  const ids = taken.flat();
  const times = own.map(({ id }) => ids.filter((other) => other === id).length);
  must(!times.some((count) => count > 1), 'Two claims at once gave the same entry.');
  must(!times.includes(0), 'Claims at once left out an entry that was due.');
  for (const entry of own) await storage.change(entry, forget);
}

async function claimsAroundChanges(storage: Storage) {
  const entry = await added(storage, { dueAt: early });
  let during: readonly Entry[] = [];
  await storage.change(entry, async (current) => {
    during = await storage.claim({ ...due, limit: 1000 });
    return current;
  });
  must(!has(during, entry), 'claim gave an entry that change was working on.');
  must(same(await storage.read(entry), entry), 'claim changed an entry that change was working on.');
  await storage.change(entry, forget);
}

async function preparesAgain(storage: Storage) {
  const entry = await added(storage);
  await Promise.all([storage.prepare(), storage.prepare()]);
  must(same(await storage.read(entry), entry), 'An entry is not the same after prepare was called again.');
}

/**
 * The rules of `Storage`, each with a check to run in a test of its own, one after another, on a storage that is
 * prepared. They cannot check a lock that is lost while the work runs, nor two processes: a package for a database
 * tests those itself.
 */
export const storageChecks: readonly StorageCheck[] = [
  { name: 'adds an entry once, and gives it back as it was', run: insertsOnce },
  { name: 'saves what the work gives, and deletes on undefined', run: changes },
  { name: 'changes nothing when there is no entry', run: leavesMissingAlone },
  { name: 'keeps the entry, and does not try again, when the work fails', run: keepsAfterError },
  { name: 'makes changes of one entry one at a time', run: changesOneAtATime },
  { name: 'lists the entries of one group by id', run: listsByGroup },
  { name: 'tells groups and ids apart that differ in case, accents or spaces', run: tellsNamesApart },
  { name: 'claims the entries that are due, the earliest first', run: claimsDue },
  { name: 'gives an entry to one of many claims at once', run: claimsOnce },
  { name: 'claims around an entry that is being changed', run: claimsAroundChanges },
  { name: 'keeps the entries when it is prepared again', run: preparesAgain },
];
