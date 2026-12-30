import type { CrmConnector } from '../contract/connector.js';
import { CredentialsError } from '../contract/credentials-error.js';
import type { Credential } from '../contract/storage.js';
import { UsageError } from '../contract/usage-error.js';
import type { ConnectionData } from '../model/connection.js';
import type { Crm } from '../runtime/api.js';
import { bounded } from '../runtime/bounded.js';
import { createCrm } from '../runtime/crm.js';
import { describe } from '../runtime/describe.js';
import type { UpdateConnection } from '../runtime/grant.js';
import { openSession, versionOf } from '../runtime/session.js';
import { signInContext } from '../runtime/sign-in-context.js';
import { statusOf } from './contents.js';
import { type CoreContext, momentIn } from './context.js';
import type { Kept, Place } from './records.js';

const dayMs = 24 * 60 * 60_000;
/** Some CRMs end a sign-in that is not used for some weeks. */
const idleMs = 7 * dayMs;
const factsTtlMs = 10 * 60_000;
const revokeTimeoutMs = 20_000;

/** When the core must look at a connection again. Null when its credentials need no upkeep. */
export function dueAtOf({ env }: CoreContext, { auth }: CrmConnector, { credentials }: ConnectionData): string | null {
  return auth.refresh !== undefined && credentials.kind === 'oauth' ? momentIn(env, idleMs) : null;
}

/** Stores what the keeper of the credentials found out. `claimed` is the record when this process holds it already. */
export function updateOf(
  ctx: CoreContext,
  { connector, id }: { readonly connector: CrmConnector; readonly id: string },
  claimed?: Credential,
): UpdateConnection {
  return async (work) => {
    const place = { id, type: connector.name };
    await ctx.records.change(
      place,
      async ({ contents }) => {
        const { connection, ended, ...rest } = contents;
        if (connection === undefined) throw new Error('The connection has no credentials.');
        const stored = { connection, ended: ended === true };
        const next = await work(stored);
        if (next === stored) return {};
        const dueAt = next.ended ? null : dueAtOf(ctx, connector, next.connection);
        return {
          contents: { ...rest, connection: next.connection, ...(next.ended ? { ended: true } : {}) },
          dueAt,
        };
      },
      claimed,
    );
  };
}

/** The version a connection uses. One that the connector no longer has gives way to the default. */
export function versionFor(connector: CrmConnector, { options }: Pick<Kept, 'options'>) {
  const kept = options['version'];
  const own = typeof kept === 'string' ? versionOf(connector, kept) : undefined;
  if (typeof kept === 'string' && own !== undefined) return { versionName: kept, version: own };
  const version = versionOf(connector, connector.defaultVersion);
  if (version === undefined) throw new UsageError(`${connector.name} does not have its own default version.`);
  return { versionName: connector.defaultVersion, version };
}

/** Notes that the CRM no longer accepts the credentials, unless somebody signed in again since. */
async function noteEnded({ records }: CoreContext, place: Place, { authorizationId }: ConnectionData): Promise<void> {
  await records.change(place, async ({ contents }) => {
    const isSame = contents.connection?.authorizationId === authorizationId && contents.ended === undefined;
    return Promise.resolve(isSame ? { contents: { ...contents, ended: true }, dueAt: null } : {});
  });
}

const signInAgain = 'The CRM no longer accepts this connection. Sign in again with its id, and open it again.';

/** Opens a connection. It sends nothing. */
export async function openConnection(ctx: CoreContext, connector: CrmConnector, id: string): Promise<Crm> {
  const { env, records, limiter, lifecycle } = ctx;
  const place = { id, type: connector.name };
  const kept = await records.read(place);
  const status = statusOf(kept.contents, env.clock.now());
  if (status === 'pending') throw new UsageError(`The sign-in of the connection "${id}" is not finished.`);
  const { connection: data } = kept.contents;
  if (status === 'failed' || data === undefined) throw new CredentialsError(signInAgain, id);
  const update = updateOf(ctx, { connector, id });
  const session = openSession({
    env,
    connector,
    connectionId: id,
    ...versionFor(connector, kept),
    data,
    update: (work) => lifecycle.run(() => update(work)),
    limiter,
    ttlMs: factsTtlMs,
    signal: lifecycle.signal(),
    refused: async (reference) => {
      await lifecycle
        .run(() => noteEnded(ctx, place, data))
        .catch((error: unknown) => {
          env.logger.error('connection_not_saved', { connectionId: id, reason: describe(error) });
        });
      return new CredentialsError(signInAgain, id, reference);
    },
  });
  return createCrm(session);
}

/** Ends the sign-in at the CRM. A failure is only logged, because the application wants the connection gone. */
async function revoke({ env }: CoreContext, connector: CrmConnector, { id, kept }: { id: string; kept: Kept }) {
  const { auth, allowedHosts, timeoutMs, name } = connector;
  const { connection } = kept.contents;
  if (auth.revoke === undefined || connection === undefined) return;
  const origin = { connector: name, version: versionFor(connector, kept).versionName, connectionId: id };
  const failed = (reason: string) => {
    env.logger.warn('revoke_failed', { ...origin, reason });
  };
  try {
    const ended = await bounded(env.clock, { timeoutMs: revokeTimeoutMs }, async (signal) =>
      auth.revoke?.(signInContext(env, origin, { allowedHosts, timeoutMs, signal }), connection.credentials),
    );
    if (ended.kind !== 'done') failed('The CRM did not answer in time.');
    // A sign-in that the CRM no longer accepts is over already.
    else if (ended.value?.ok === false && ended.value.error.code !== 'auth_required') failed(ended.value.error.message);
  } catch (error) {
    failed(describe(error));
  }
}

/** Ends the sign-in at the CRM and deletes the connection. An id that is not there is not an error. */
export async function deleteConnection(ctx: CoreContext, connector: CrmConnector, id: string): Promise<void> {
  await ctx.records.remove({ id, type: connector.name }, (kept) => revoke(ctx, connector, { id, kept }));
}
