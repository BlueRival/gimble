import { type Renewal, renewConnection } from './connections.js';
import type { ConnectionRef, ServerContext } from './context.js';
import type { Collection, Entry } from './storage.js';
import { renewWatch } from './watches.js';

/** What one round of maintenance did in this process. */
export interface Maintained {
  readonly renewed: number;
  /** The connections that work again only after a person signs in. */
  readonly signInNeeded: readonly ConnectionRef[];
  /** The connections that could not be renewed now. They are tried again within a day. */
  readonly failed: readonly ConnectionRef[];
  /** The connections whose watch will end and could not be started again now. That is tried again after an hour. */
  readonly watchesFailed: readonly ConnectionRef[];
}

const minuteMs = 60_000;
/** How long a process has for what it took, before another one takes it. */
const claimMs = { setup: 0, connection: 10 * minuteMs, watch: 60 * minuteMs };
/** Few at once, because each one can hold a connection to the database while a CRM answers. */
const batchSize = 5;
const roundSize = 100;

type Kept = Extract<Collection, keyof typeof claimMs>;

/** Works on the entries that are due and that no other process has taken, up to the size of a round. */
async function forDue<T>(
  { input: { storage }, in: at }: ServerContext,
  collection: Kept,
  work: (entry: Entry) => Promise<T>,
): Promise<readonly T[]> {
  const done: T[] = [];
  while (done.length < roundSize) {
    const query = { collection, before: at(0), until: at(claimMs[collection]), limit: batchSize };
    const mine = await storage.claim(query);
    done.push(...(await Promise.all(mine.map(work))));
    if (mine.length < batchSize) break;
  }
  return done;
}

/** Keeps one that throws from holding up the others. It comes back when its claim runs out. */
async function guarded<T>({ runtime }: ServerContext, { collection, id }: Entry, work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    runtime.logger?.error('maintenance_failed', { collection, id, reason: String(error) });
    return undefined;
  }
}

/** Deletes setups that ended, and renews the connections and the watches that are due. */
export async function maintain(ctx: ServerContext): Promise<Maintained> {
  await forDue(ctx, 'setup', async (entry) => ctx.input.storage.change(entry, async () => Promise.resolve(undefined)));
  const looked = await forDue(ctx, 'connection', async (entry) => {
    const came = (await guarded(ctx, entry, async () => renewConnection(ctx, entry))) ?? 'failed';
    return { came, connection: { group: entry.group, connectionId: entry.id } };
  });
  const watches = await forDue(ctx, 'watch', async (entry) => guarded(ctx, entry, async () => renewWatch(ctx, entry)));
  const those = (kind: Renewal) => looked.filter(({ came }) => came === kind).map(({ connection }) => connection);
  return {
    renewed: those('renewed').length,
    signInNeeded: those('sign_in_needed'),
    failed: those('failed'),
    watchesFailed: watches.flatMap((connection) => connection ?? []),
  };
}
