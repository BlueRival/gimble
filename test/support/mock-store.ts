import type { ConnectionData } from '../../src/model/connection.js';
import type { StoredConnection, UpdateConnection } from '../../src/runtime/grant.js';

/** A storage that holds one connection. Its `update` runs one at a time. */
export function mockStore(initial: ConnectionData) {
  let stored: StoredConnection | undefined = { connection: initial, ended: false };
  let last: Promise<void> = Promise.resolve();
  let updates = 0;
  let failures = 0;
  let runs = 1;

  const locked = async (work: Parameters<UpdateConnection>[0]): Promise<void> => {
    updates += 1;
    if (stored === undefined) return;
    let next = await work(stored);
    for (let run = 1; run < runs; run += 1) next = await work(stored);
    if (failures > 0) {
      failures -= 1;
      throw new Error('The database is down');
    }
    stored = next;
  };
  const update: UpdateConnection = (work) => {
    const mine = last.then(() => locked(work));
    last = mine.catch(() => undefined);
    return mine;
  };
  return {
    update,
    stored: () => {
      if (stored === undefined) throw new Error('The connection was deleted');
      return stored;
    },
    replace: (connection: ConnectionData, ended = false) => {
      stored = { connection, ended };
    },
    delete: () => {
      stored = undefined;
    },
    updates: () => updates,
    /** The next save fails after `work` has run. */
    failNextSave: () => {
      failures = 1;
    },
    /** Runs `work` this many times for each update, like a change that is tried again. */
    runWork: (times: number) => {
      runs = times;
    },
  };
}
