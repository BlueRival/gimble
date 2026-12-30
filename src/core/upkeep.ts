import type { Clock } from '../contract/services.js';
import type { Credential } from '../contract/storage.js';
import { describe } from '../runtime/describe.js';
import { report } from '../runtime/report.js';
import { grantOf } from '../runtime/session.js';
import { updateOf, versionFor } from './connections.js';
import { type CoreContext, momentIn } from './context.js';
import { startCycle } from './cycle.js';

/** A connection that could not be renewed is tried again after this. */
const retryMs = 24 * 60 * 60_000;
/** Few at once, so that a round asks little of the storage and the CRMs. */
const batchSize = 5;
const roundSize = 100;

/** Does what one record needs. Gives false when it must be tried again later. */
async function tend(ctx: CoreContext, credential: Credential): Promise<boolean> {
  const { env, records, connectors } = ctx;
  const { id, type } = credential;
  const connector = connectors.get(type);
  // The application was started without this connector. Its connections stay for when it is back.
  if (connector === undefined) return false;
  const kept = records.open(credential);
  const { connection: data, ended } = kept.contents;
  if (data === undefined) return records.change(credential, async () => Promise.resolve('delete'), credential);
  if (ended === true) return records.change(credential, async () => Promise.resolve({ dueAt: null }), credential);
  const origin = { connector: type, version: versionFor(connector, kept).versionName, connectionId: id };
  const update = updateOf(ctx, { connector, id }, credential);
  const renewed = await grantOf({ env, connector, origin, data, update }).renew(data.credentials);
  if (renewed.ok) return true;
  report({ env, origin, operation: 'upkeep' }, renewed);
  return renewed.error.code === 'auth_required';
}

/** Tends one record. One that fails does not hold up the others. */
async function look(ctx: CoreContext, credential: Credential): Promise<void> {
  const { env, records } = ctx;
  const isDone = await tend(ctx, credential).catch((error: unknown) => {
    env.logger.error('upkeep_failed', { connectionId: credential.id, reason: describe(error) });
    return false;
  });
  if (!isDone) await records.defer(credential, momentIn(env, retryMs));
}

/** Renews the connections that are due and deletes the ones nobody signed in to. Says whether there were any. */
export async function runUpkeep(ctx: CoreContext): Promise<boolean> {
  let done = 0;
  while (done < roundSize && !ctx.lifecycle.signal().aborted) {
    const mine = await ctx.records.claimDue(batchSize);
    await Promise.all(mine.map((credential) => look(ctx, credential)));
    done += mine.length;
    if (mine.length < batchSize) break;
  }
  return done > 0;
}

/** Runs the upkeep again and again until the function it gives is called. */
export function startUpkeep(ctx: CoreContext, clock: Clock): () => Promise<void> {
  const { random, logger } = ctx.env;
  return startCycle({
    clock,
    random: random.fraction,
    round: () => runUpkeep(ctx),
    failed: (reason) => {
      logger.error('upkeep_failed', { reason });
    },
  });
}
