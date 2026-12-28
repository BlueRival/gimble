import { randomUUID } from 'node:crypto';
import { fail, type Outcome } from '../contract/outcome.js';
import { connect, type ConnectInput, renew, type Target } from '../runtime/connect.js';
import { inspect, revoke } from '../runtime/manage.js';
import { type ServerContext, type Ended, type ConnectionRef, StoredConnection } from './context.js';
import { targetFor } from './options.js';
import type { Entry, EntryKey } from './storage.js';

/** A connection, without its credentials. */
export interface ConnectionInfo extends ConnectionRef {
  readonly target: string;
  /** The name of the account at the CRM. Absent when the CRM gives none. */
  readonly account?: string;
  /** Whether a person must sign in again before the connection works. */
  readonly signInNeeded: boolean;
}

const dayMs = 24 * 60 * 60_000;
/** A connection nobody used for this long is renewed. */
export const idleMs = 7 * dayMs;
const retryMs = dayMs;

export const missing = fail('not_found', 'There is no such connection.');

const keyOf = (id: string): EntryKey => ({ collection: 'connection', id });

interface Held {
  readonly entry: Entry;
  readonly stored: StoredConnection;
}

/** Reads a connection of this customer. One of another customer does not exist. */
export async function heldBy(
  { input, vault }: ServerContext,
  { group, connectionId }: ConnectionRef,
): Promise<Outcome<Held>> {
  const entry = await input.storage.read(keyOf(connectionId));
  if (entry?.group !== group) return missing;
  const stored = vault.open(entry, StoredConnection);
  return stored.ok ? { ok: true, value: { entry, stored: stored.value } } : stored;
}

/** Changes what is stored about a connection. Gives false when there is no such connection. */
export async function amend(
  { input, vault }: ServerContext,
  { connectionId }: ConnectionRef,
  edit: (stored: StoredConnection) => StoredConnection,
): Promise<boolean> {
  return input.storage.change(keyOf(connectionId), async (current) => {
    const now = vault.open(current, StoredConnection);
    if (!now.ok) return Promise.resolve(current);
    return Promise.resolve({ value: vault.seal(current, edit(now.value)), dueAt: current.dueAt });
  });
}

export interface NewConnection {
  readonly group: string;
  readonly target: string;
  readonly connection: string;
  readonly account: string | undefined;
  /** The connection that was signed in to again. */
  readonly replaces: string | undefined;
}

/** Saves a connection that a setup made, and gives its id. */
export async function keep(ctx: ServerContext, made: NewConnection): Promise<Outcome<string>> {
  const { group, target, connection, account, replaces } = made;
  const { storage } = ctx.input;
  const place = { ...keyOf(replaces ?? randomUUID()), group };
  const stored: StoredConnection = {
    target,
    connection,
    ...(account === undefined ? {} : { account }),
    signInNeeded: false,
  };
  const content = { value: ctx.vault.seal(place, stored), dueAt: ctx.in(idleMs) };
  const saved =
    replaces === undefined
      ? await storage.insert({ ...place, ...content })
      : await storage.change(place, async (current) => {
          const old = ctx.vault.open(current, StoredConnection);
          const watchId = old.ok ? old.value.watchId : undefined;
          if (watchId === undefined) return Promise.resolve(content);
          return Promise.resolve({ ...content, value: ctx.vault.seal(place, { ...stored, watchId }) });
        });
  return saved ? { ok: true, value: place.id } : missing;
}

/** The connection with a refresh that is saved under the lock of the storage. */
async function inputFor(ctx: ServerContext, owned: ConnectionRef): Promise<Outcome<ConnectInput>> {
  const held = await heldBy(ctx, owned);
  if (!held.ok) return held;
  const { entry, stored } = held.value;
  const target = await targetFor(ctx, stored.target, owned.group);
  if (!target.ok) return target;
  const update: ConnectInput['update'] = async (work) => {
    let saved: string | undefined;
    await ctx.input.storage.change(entry, async (current) => {
      const now = ctx.vault.open(current, StoredConnection);
      if (!now.ok) throw new Error(now.error.message);
      saved = await work(now.value.connection);
      if (saved === now.value.connection) return current;
      const next = { ...now.value, connection: saved, signInNeeded: false };
      return { value: ctx.vault.seal(entry, next), dueAt: ctx.in(idleMs) };
    });
    if (saved === undefined) throw new Error('The connection was deleted.');
    return saved;
  };
  const { connection } = stored;
  const { connectionId } = owned;
  const { limiter, runtime } = ctx;
  return { ok: true, value: { ...runtime, ...target.value, limiter, connection, connectionId, update } };
}

export async function openConnection(ctx: ServerContext, owned: ConnectionRef) {
  const input = await inputFor(ctx, owned);
  return input.ok ? connect(input.value) : input;
}

export async function listConnections(
  { input, vault, runtime }: ServerContext,
  query: { readonly group: string | undefined; readonly after?: string; readonly limit: number },
): Promise<readonly ConnectionInfo[]> {
  const entries = await input.storage.list({ collection: 'connection', ...query });
  return entries.flatMap((entry) => {
    const { id: connectionId, group } = entry;
    const stored = vault.open(entry, StoredConnection);
    if (!stored.ok) {
      runtime.logger?.warn('stored_connection_unreadable', { connectionId });
      return [];
    }
    const { connection: _, watchId: __, ...shown } = stored.value;
    return [{ group, connectionId, ...shown }];
  });
}

/** The name of the account in a saved connection. */
export function accountOf(target: Parameters<typeof inspect>[0]): string | undefined {
  const summary = inspect(target);
  return summary.ok ? summary.value.tenantName : undefined;
}

/** Whether nothing is left to end at the CRM: it is done, was done before, or cannot be done at this CRM. */
const isOver = (ended: Ended<void>) => ended.ok || ['unsupported', 'auth_required'].includes(ended.error.code);

/** Ends the sign-in of a stored connection at the CRM. */
async function endSignIn(ctx: ServerContext, entry: Entry, target: Ended<Target>): Promise<Ended<void>> {
  const stored = ctx.vault.open(entry, StoredConnection);
  if (!stored.ok) return stored;
  return target.ok ? revoke({ ...ctx.runtime, ...target.value, connection: stored.value.connection }) : target;
}

/**
 * Ends the sign-in at the CRM and deletes the connection. When the CRM cannot end it, the connection stays, unless
 * `force` is set.
 */
export async function disconnect(ctx: ServerContext, owned: ConnectionRef, force: boolean): Promise<Ended<void>> {
  const { storage } = ctx.input;
  const key = keyOf(owned.connectionId);
  const entry = await storage.read(key);
  if (entry?.group !== owned.group) return missing;
  const stored = ctx.vault.open(entry, StoredConnection);
  // Before the lock, because it reads the storage, and the application may read its own database for it.
  const target = stored.ok ? await targetFor(ctx, stored.value.target, owned.group) : stored;
  let result: Ended<void> = missing;
  await storage.change(key, async (current) => {
    const ended = await endSignIn(ctx, current, target);
    const deletes = force || isOver(ended);
    result = deletes ? { ok: true, value: undefined } : ended;
    return deletes ? undefined : current;
  });
  return result;
}

/** What one connection needs after an attempt to renew it. */
export type Renewal = 'renewed' | 'sign_in_needed' | 'failed';

/** Whether it was noted before that a person must sign in. */
function isKnown({ vault }: ServerContext, entry: Entry): boolean {
  const stored = vault.open(entry, StoredConnection);
  return stored.ok && stored.value.signInNeeded;
}

/** Renews one connection, and notes when to look at it again and whether a person must sign in. */
export async function renewConnection(ctx: ServerContext, entry: Entry): Promise<Renewal> {
  const owned = { group: entry.group, connectionId: entry.id };
  const input = await inputFor(ctx, owned);
  const got = input.ok ? await renew(input.value) : input;
  const signInNeeded = !got.ok && got.error.code === 'auth_required';
  // Before it is noted, so that the application hears of it again when it could not take it.
  if (signInNeeded && !isKnown(ctx, entry)) await ctx.input.onSignInNeeded?.(owned);
  await ctx.input.storage.change(entry, async (current) => {
    const now = ctx.vault.open(current, StoredConnection);
    const dueAt = ctx.in(got.ok ? idleMs : retryMs);
    // A person who signed in again in the meantime has made another value, which is good.
    const isTheSame = now.ok && input.ok && now.value.connection === input.value.connection;
    if (!isTheSame) return Promise.resolve({ value: current.value, dueAt });
    return Promise.resolve({ value: ctx.vault.seal(entry, { ...now.value, signInNeeded }), dueAt });
  });
  if (got.ok) return 'renewed';
  return signInNeeded ? 'sign_in_needed' : 'failed';
}
