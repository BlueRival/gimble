import { AsyncLocalStorage } from 'node:async_hooks';
import type { Entry, EntryContent, EntryKey, Storage } from '../../src/server.js';

const nameOf = ({ collection, id }: EntryKey) => `${collection}/${id}`;

/** A storage in memory. Without its lock it is one that a correct check must refuse. */
export function memoryStorage({ locks = true }: { readonly locks?: boolean } = {}) {
  const rows = new Map<string, Entry>();
  const busy = new Set<string>();
  const last = new Map<string, Promise<boolean>>();
  const inWork = new AsyncLocalStorage<boolean>();
  /** Work that calls the storage would wait forever on a database whose connections are all in use. */
  const outside = () => {
    if (inWork.getStore() === true) throw new Error('The storage was called while change was at work.');
  };
  const changeNow = async (key: EntryKey, work: (current: Entry) => Promise<EntryContent | undefined>) => {
    const current = rows.get(nameOf(key));
    if (current === undefined) return false;
    busy.add(nameOf(key));
    const next = await inWork.run(true, async () => work(current)).finally(() => busy.delete(nameOf(key)));
    if (next === undefined) rows.delete(nameOf(key));
    else rows.set(nameOf(key), { ...current, value: next.value, dueAt: next.dueAt });
    return true;
  };
  const sorted = (collection: Entry['collection'], by: (entry: Entry) => string) =>
    [...rows.values()]
      .filter((entry) => entry.collection === collection)
      .toSorted((a, b) => (by(a) < by(b) ? -1 : Number(by(a) > by(b))));
  const storage: Storage = {
    insert: async (entry) => {
      outside();
      if (rows.has(nameOf(entry))) return false;
      rows.set(nameOf(entry), entry);
      return true;
    },
    read: async (key) => {
      outside();
      return rows.get(nameOf(key));
    },
    change: async (key, work) => {
      outside();
      if (!locks) return changeNow(key, work);
      const before = last.get(nameOf(key)) ?? Promise.resolve(false);
      const mine = before.catch(() => false).then(async () => changeNow(key, work));
      last.set(nameOf(key), mine);
      return mine;
    },
    list: async ({ collection, group, after = '', limit }) =>
      sorted(collection, ({ id }) => id)
        .filter((entry) => (group === undefined || entry.group === group) && entry.id > after)
        .slice(0, limit),
    claim: async ({ collection, before, until, limit }) => {
      const taken = sorted(collection, ({ dueAt }) => dueAt)
        .filter((entry) => entry.dueAt < before && !busy.has(nameOf(entry)))
        .slice(0, limit)
        .map((entry) => ({ ...entry, dueAt: until }));
      for (const entry of taken) rows.set(nameOf(entry), entry);
      return taken;
    },
    prepare: async () => undefined,
    close: async () => undefined,
  };
  return { rows, storage };
}
