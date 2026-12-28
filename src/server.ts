// How people and CRMs reach a connection: sign-in routes, stored connections, and their upkeep. A package for a web
// framework calls `handle`, and a package for a database implements `Storage`. Neither knows the other.
import { UsageError } from './contract/usage-error.js';
import type { Result } from './model/result.js';
import { type ConnectionInfo, listConnections, openConnection } from './server/connections.js';
import type { ServerContext, ServerInput, Caller, Ended, ConnectionRef } from './server/context.js';
import { type OptionsStore, optionsStore } from './server/options.js';
import { handle } from './server/routes.js';
import { disconnectAll, endWatch, type StartedWatch, startWatch, type WatchRequest } from './server/watches.js';
import { startCycle } from './server/cycle.js';
import { maintain, type Maintained } from './server/maintain.js';
import { createVault } from './server/vault.js';
import type { Client } from './runtime/api.js';
import { createLimiter } from './runtime/limiter.js';
import { finish } from './runtime/report.js';
import { backgroundClock, createEnvironment, systemClock } from './runtime/environment.js';

export type { Maintained } from './server/maintain.js';
export type { ConnectionInfo } from './server/connections.js';
export type { StartedWatch, WatchRequest } from './server/watches.js';
export type { OptionsStore, TargetRef } from './server/options.js';
export type { ServerInput, Caller, Ended, ConnectionRef, ReceivedChanges, ShownStep } from './server/context.js';
export type { Collection, Entry, EntryContent, EntryKey, Storage } from './server/storage.js';

export interface Server {
  /** Answers a request to one of the routes. `caller` is undefined when nobody is signed in to the application. */
  handle: (request: Request, caller: Caller | undefined) => Promise<Response>;
  /** Opens a stored connection of a group, to read and write its records. Close the client when the work is done. */
  open: (connection: ConnectionRef) => Promise<Result<Client>>;
  /** The connections of a group, sorted by id, 100 at a time. `after` is the last id of the page before. */
  connections: (query: { readonly group: string; readonly after?: string }) => Promise<readonly ConnectionInfo[]>;
  /** The connections of all groups, in the same way. Show them only to the operator of the application. */
  allConnections: (query?: { readonly after?: string }) => Promise<readonly ConnectionInfo[]>;
  /** Ends the sign-in at the CRM and deletes the connection, which stays when that fails, unless `force` is true. */
  disconnect: (connection: ConnectionRef & { readonly force?: boolean }) => Promise<Ended<void>>;
  /**
   * Asks the CRM to report the changes of a connection, which go to `onChanges`. A connection has one watch, and a new
   * one takes the place of the old one. Show `steps`, when there are any, to an administrator of the CRM account.
   */
  watch: (input: WatchRequest) => Promise<Ended<StartedWatch>>;
  /** Ends the watch of a connection. It stays when the CRM cannot end it. */
  unwatch: (connection: ConnectionRef) => Promise<Ended<void>>;
  /** Connector options that customers bring themselves. Let only an administrator of the customer change them. */
  readonly options: OptionsStore;
  /**
   * Does one round of the upkeep that the server does by itself. It renews connections that nobody used for a week,
   * because an unused sign-in ends at some CRMs, starts watches again before they end, and deletes setups that ended.
   * Call it only on a host that stops the process between requests, about once an hour.
   */
  maintain: () => Promise<Maintained>;
  /** Ends the upkeep, once what is under way is done. The storage stays open, because the application opened it. */
  close: () => Promise<void>;
}

const pageSize = 100;

function contextOf(input: ServerInput): ServerContext {
  const { publicUrl, returnTo, storage: _, keys, target: __, onChanges: ___, limiter, ...runtime } = input;
  if (!URL.canParse(publicUrl) || !URL.canParse(returnTo)) {
    throw new UsageError('Give publicUrl and returnTo as whole addresses, such as https://app.example.com/crm.');
  }
  const { clock = systemClock } = runtime;
  return {
    input: { ...input, publicUrl: publicUrl.replace(/\/$/, '') },
    runtime,
    limiter: limiter ?? createLimiter({ clock }),
    vault: createVault(keys),
    in: (ms) => new Date(clock.now() + ms).toISOString(),
  };
}

async function opened(ctx: ServerContext, owned: ConnectionRef): Promise<Result<Client>> {
  const got = await openConnection(ctx, owned);
  if (got.ok) {
    // `watch` starts watches, because the server must know each one to take its requests.
    const { changes: _, ...client } = got.value;
    return { ok: true, value: client };
  }
  const origin = { connectorId: 'unknown', version: 'unknown', connectionId: owned.connectionId };
  return finish({ env: createEnvironment(ctx.runtime), origin, operation: 'open' }, got);
}

/** Whether a round of maintenance found anything to do. */
const foundWork = ({ renewed, ...others }: Maintained) =>
  renewed > 0 || Object.values(others).some(({ length }) => length > 0);

/**
 * Puts together the routes and the stored connections of an application, and keeps their sign-ins alive until `close`.
 * Any number of processes can do so on one storage.
 */
export function createServer(input: ServerInput): Server {
  const ctx = contextOf(input);
  const stop = startCycle({
    clock: ctx.runtime.clock ?? backgroundClock,
    random: Math.random,
    round: async () => foundWork(await maintain(ctx)),
    failed: (reason) => ctx.runtime.logger?.error('maintenance_failed', { reason }),
  });
  return {
    handle: async (request, caller) => handle(ctx, request, caller),
    open: async (connection) => opened(ctx, connection),
    connections: async (query) => listConnections(ctx, { ...query, limit: pageSize }),
    allConnections: async (query = {}) => listConnections(ctx, { ...query, group: undefined, limit: pageSize }),
    disconnect: async ({ force = false, ...connection }) => disconnectAll(ctx, connection, force),
    watch: async (asked) => startWatch(ctx, asked),
    unwatch: async (connection) => endWatch(ctx, connection, false),
    options: optionsStore(ctx),
    maintain: async () => maintain(ctx),
    close: stop,
  };
}
