import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Answers, BrowserSignIn, CrmConnector } from '../contract/connector.js';
import type { Next, Returned, Started } from '../contract/transport.js';
import { UsageError } from '../contract/usage-error.js';
import { Instant } from '../model/primitives.js';
import { checkAnswers } from '../runtime/answers.js';
import { parseInput } from '../runtime/parse.js';
import { report } from '../runtime/report.js';
import { sameSecret } from '../runtime/secret.js';
import { signInContext } from '../runtime/sign-in-context.js';
import type { FlowAuth, FlowInput } from './api.js';
import { dueAtOf } from './connections.js';
import { type Contents, isExpired, type SignInData, UserIdSchema, withoutSignIn } from './contents.js';
import { type CoreContext, momentIn, newConnection } from './context.js';
import { notOffered, signedInBy, siteOf } from './direct.js';
import type { Change, Place } from './records.js';

const lifetimeMs = 30 * 60_000;
/** How long a connection that nobody signed in to is kept after that, so that its status can still be read. */
const keptMs = 24 * 60 * 60_000;

const Input = z.strictObject({
  userId: UserIdSchema,
  successUrl: z.string().min(1),
  failureUrl: z.string().min(1),
  replace: z.string().exactOptional(),
  values: z.record(z.string(), z.string()).exactOptional(),
});

/** Why a sign-in did not work, as the page at `failureUrl` gets it. */
type FlowError = 'user_mismatch' | 'denied' | 'expired' | 'failed';

/** A sign-in that a browser arrived for. */
interface Arrived {
  readonly connector: CrmConnector;
  readonly place: Place;
  readonly signIn: SignInData;
}

const refused: Next = { refused: true };

function offeredBy(connector: CrmConnector): BrowserSignIn {
  const { oauth } = connector.auth;
  if (oauth === undefined) throw notOffered(connector, 'oauth');
  return oauth;
}

function checkInput(input: FlowInput, { fields }: BrowserSignIn) {
  const checked = parseInput(input, Input);
  if (!checked.ok) throw new UsageError('The input of oauth.create is not valid.', checked.issues);
  const answers = checkAnswers(fields, checked.value.values ?? {});
  if (!answers.ok) throw new UsageError('The values for the sign-in are not valid.', answers.error.issues);
  return { ...checked.value, values: answers.value };
}

/** Makes the secrets of one sign-in, and the address of the sign-in page. */
function prepare(
  { env, transport }: CoreContext,
  connector: CrmConnector,
  { id, values }: { readonly id: string; readonly values: Answers },
): Pick<SignInData, 'state' | 'url' | 'pkceVerifier' | 'expiresAt'> {
  const oauth = offeredBy(connector);
  const state = `${id}.${env.random.id()}`;
  const pkce = oauth.pkce ? { pkceVerifier: env.random.id() } : {};
  const challenge =
    pkce.pkceVerifier === undefined
      ? {}
      : { pkceChallenge: createHash('sha256').update(pkce.pkceVerifier).digest('base64url') };
  const returnUrl = transport.returnUrl(connector.name);
  const url = oauth.authorizationUrl({ returnUrl, state, values, ...challenge });
  if (!url.ok) throw new UsageError(url.error.message, url.error.issues);
  return { state, url: url.value, ...pkce, expiresAt: Instant.parse(momentIn(env, lifetimeMs)) };
}

/** Keeps a new sign-in: with a new connection, or with the one it is to replace the credentials of. */
async function keep(ctx: CoreContext, connector: CrmConnector, { id, replaces, signIn }: Keeping): Promise<void> {
  const place = { id, type: connector.name };
  const dueAt = momentIn(ctx.env, lifetimeMs + keptMs);
  if (!replaces) {
    const options = { version: connector.defaultVersion };
    await ctx.records.add(place, { contents: { signIn }, options, dueAt });
    return;
  }
  const isThere = await ctx.records.change(place, async ({ contents }) =>
    // Credentials that work have their own time to be looked at.
    Promise.resolve({ contents: { ...contents, signIn }, ...(contents.connection === undefined ? { dueAt } : {}) }),
  );
  if (!isThere) throw new UsageError(`${connector.name} has no connection with the id "${id}".`);
}

interface Keeping {
  readonly id: string;
  readonly replaces: boolean;
  readonly signIn: SignInData;
}

/** The sign-ins of one connector that happen in the browser. */
export function createFlowAuth(ctx: CoreContext, connector: CrmConnector): FlowAuth {
  const { env, records, transport, lifecycle } = ctx;
  return {
    create: (input) =>
      lifecycle.run(async () => {
        const { replace, ...checked } = checkInput(input, offeredBy(connector));
        const id = replace ?? env.random.uuid(env.clock.now());
        if (replace !== undefined) await records.read({ id, type: connector.name });
        const signIn = { ...checked, ...prepare(ctx, connector, { id, values: checked.values }) };
        await keep(ctx, connector, { id, replaces: replace !== undefined, signIn });
        return { id, url: transport.signInUrl(connector.name, id) };
      }),
  };
}

/** Finds the sign-in that a browser came for. Gives undefined when there is none, or its browser came back before. */
async function arrivedFor(
  { connectors, records }: CoreContext,
  name: string,
  id: string,
): Promise<Arrived | undefined> {
  const connector = connectors.get(name);
  if (connector === undefined) return undefined;
  const place = { id, type: name };
  const signIn = (await records.find(place))?.contents.signIn;
  return signIn === undefined || signIn.taken === true ? undefined : { connector, place, signIn };
}

/**
 * Changes a connection while its sign-in is still the one that this browser came for. Gives false when it is not, or
 * when `decide` gives nothing to change.
 */
async function changeOwn(
  { records }: CoreContext,
  { place, signIn }: Arrived,
  decide: (contents: Contents) => Change | undefined,
): Promise<boolean> {
  const result = { isDone: false };
  await records.change(place, async ({ contents }) => {
    const change = contents.signIn?.state === signIn.state ? decide(contents) : undefined;
    result.isDone = change !== undefined;
    return Promise.resolve(change ?? {});
  });
  return result.isDone;
}

/** Ends a sign-in without a connection. Credentials from before stay as they are. */
async function cancel(ctx: CoreContext, arrived: Arrived, error: FlowError): Promise<Next> {
  await changeOwn(ctx, arrived, (contents) => ({ contents: withoutSignIn(contents) }));
  return { url: arrived.signIn.failureUrl, add: { connectionId: arrived.place.id, error } };
}

/** Why this browser may not go on, or undefined when it may. */
function problemOf({ env }: CoreContext, { signIn }: Arrived, userId: Started['userId']): FlowError | undefined {
  if (userId !== signIn.userId) return 'user_mismatch';
  return isExpired(signIn, env.clock.now()) ? 'expired' : undefined;
}

/** Answers a browser that came to start a sign-in: it goes on to the sign-in page of the CRM. */
export async function startSignIn(ctx: CoreContext, { connector, id, userId }: Started): Promise<Next> {
  const arrived = await arrivedFor(ctx, connector, id);
  if (arrived === undefined) return refused;
  const problem = problemOf(ctx, arrived, userId);
  return problem === undefined ? { url: arrived.signIn.url, add: {} } : cancel(ctx, arrived, problem);
}

/** Marks a sign-in as used. Gives false when another request did so first, because a code works only once. */
async function take(ctx: CoreContext, arrived: Arrived): Promise<boolean> {
  return changeOwn(ctx, arrived, (contents) =>
    contents.signIn?.taken === true
      ? undefined
      : { contents: { ...contents, signIn: { ...arrived.signIn, taken: true } } },
  );
}

/** Exchanges the code for credentials and stores them. */
async function finishSignIn(ctx: CoreContext, arrived: Arrived, returned: Answers): Promise<Next> {
  const { connector, place, signIn } = arrived;
  const { values, pkceVerifier, successUrl } = signIn;
  const site = siteOf(ctx, connector, { operation: 'oauth.create', id: place.id });
  const context = signInContext(ctx.env, site.origin, connector);
  const returnUrl = ctx.transport.returnUrl(connector.name);
  const pkce = pkceVerifier === undefined ? {} : { pkceVerifier };
  const signed = await signedInBy(site, async () =>
    offeredBy(connector).exchange(context, { returnUrl, returned, values, ...pkce }),
  );
  if (!signed.ok) return cancel(ctx, arrived, 'failed');
  const connection = newConnection(ctx.env, signed.value);
  const isStored = await changeOwn(ctx, arrived, () => ({
    contents: { connection },
    dueAt: dueAtOf(ctx, connector, connection),
  }));
  return isStored ? { url: successUrl, add: { connectionId: place.id } } : cancel(ctx, arrived, 'failed');
}

/** What a CRM said when it sent the browser back without a code (RFC 6749 section 4.1.2.1). */
function refusedByCrm(ctx: CoreContext, arrived: Arrived, returned: Answers): FlowError {
  const { error: code = '', error_description: message } = returned;
  const site = siteOf(ctx, arrived.connector, { operation: 'oauth.create', id: arrived.place.id });
  report(site, {
    ok: false,
    error: { code: 'permission_denied', message: 'The CRM did not sign the user in.', retryable: false },
    diagnostic: { code, ...(message === undefined ? {} : { message }) },
  });
  return code === 'access_denied' ? 'denied' : 'failed';
}

/** Answers a browser that a CRM sent back: it goes to the application, with the connection or with an error. */
export async function returnFromCrm(ctx: CoreContext, { connector, userId, values }: Returned): Promise<Next> {
  const { state = '' } = values;
  const [id = ''] = state.split('.');
  const arrived = await arrivedFor(ctx, connector, id);
  if (arrived === undefined || !sameSecret(state, arrived.signIn.state)) return refused;
  const problem = problemOf(ctx, arrived, userId);
  if (problem !== undefined) return cancel(ctx, arrived, problem);
  if (values['error'] !== undefined) return cancel(ctx, arrived, refusedByCrm(ctx, arrived, values));
  return (await take(ctx, arrived)) ? finishSignIn(ctx, arrived, values) : refused;
}
