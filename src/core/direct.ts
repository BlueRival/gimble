import type { Answers, CrmConnector } from '../contract/connector.js';
import { fail, type Failure, type Outcome } from '../contract/outcome.js';
import { UsageError } from '../contract/usage-error.js';
import { type ConnectionData, SignedIn } from '../model/connection.js';
import type { ErrorCode } from '../model/errors.js';
import { checkAnswers } from '../runtime/answers.js';
import { describe } from '../runtime/describe.js';
import { received } from '../runtime/output.js';
import type { Site } from '../runtime/report.js';
import { signInContext } from '../runtime/sign-in-context.js';
import type { AuthMethod, DirectAuth, Stored } from './api.js';
import { dueAtOf } from './connections.js';
import { type CoreContext, newConnection } from './context.js';

type DirectMethod = Exclude<AuthMethod, 'oauth'>;

interface Offer {
  readonly connector: CrmConnector;
  readonly method: DirectMethod;
}

/** Where a sign-in happens, for the log. */
export function siteOf(
  { env }: CoreContext,
  { name, defaultVersion }: CrmConnector,
  { operation, id }: { readonly operation: string; readonly id?: string },
): Site {
  const own = id === undefined ? {} : { connectionId: id };
  return { env, origin: { connector: name, version: defaultVersion, ...own }, operation };
}

/** The error for a way to sign in that `connectors()` does not list. */
export function notOffered({ name }: CrmConnector, method: AuthMethod): UsageError {
  return new UsageError(`${name} does not offer the sign-in "${method}" here. connectors() lists what it offers.`);
}

const signInBroke = fail('internal', 'The connector failed when it signed in.');

/** Runs a sign-in of a connector and checks what it gave. */
export async function signedInBy(site: Site, signIn: () => Promise<Outcome<SignedIn>>): Promise<Outcome<SignedIn>> {
  const answered = await signIn().catch((error: unknown): Failure => ({
    ...signInBroke,
    diagnostic: { message: describe(error) },
  }));
  return received(site, SignedIn, answered);
}

/** The codes that say something about what the person filled in. */
const refusals: readonly ErrorCode[] = ['validation_failed', 'auth_required', 'permission_denied'];

function notStored({ error: { code, message, issues } }: Failure): Stored {
  const error = refusals.includes(code) ? 'rejected' : 'unavailable';
  return { ok: false, error, issues: issues ?? [{ path: '', message }] };
}

/** Signs in with values, and gives the connection or why there is none. */
async function attempt(
  ctx: CoreContext,
  { connector, method }: Offer,
  { values, ...own }: { readonly values: Answers; readonly operation: string; readonly id?: string },
): Promise<Outcome<ConnectionData>> {
  const signIn = connector.auth[method];
  if (signIn === undefined) throw notOffered(connector, method);
  const answers = checkAnswers(signIn.fields, values);
  if (!answers.ok) return answers;
  const site = siteOf(ctx, connector, own);
  const context = signInContext(ctx.env, site.origin, connector);
  const signed = await signedInBy(site, async () => signIn.signIn(context, answers.value));
  return signed.ok ? { ok: true, value: newConnection(ctx.env, signed.value) } : signed;
}

async function create(ctx: CoreContext, offer: Offer, values: Answers): Promise<Stored> {
  const { connector, method } = offer;
  const { env, records } = ctx;
  const signed = await attempt(ctx, offer, { values, operation: `${method}.create` });
  if (!signed.ok) return notStored(signed);
  const id = env.random.uuid(env.clock.now());
  const options = { version: connector.defaultVersion };
  const dueAt = dueAtOf(ctx, connector, signed.value);
  await records.add({ id, type: connector.name }, { contents: { connection: signed.value }, options, dueAt });
  return { ok: true, id };
}

async function update(ctx: CoreContext, offer: Offer, { id, values }: { id: string; values: Answers }) {
  const { connector, method } = offer;
  const place = { id, type: connector.name };
  await ctx.records.read(place);
  const signed = await attempt(ctx, offer, { values, id, operation: `${method}.update` });
  if (!signed.ok) return notStored(signed);
  const change = { contents: { connection: signed.value }, dueAt: dueAtOf(ctx, connector, signed.value) };
  const isThere = await ctx.records.change(place, async () => Promise.resolve(change));
  if (!isThere) throw new UsageError(`The connection "${id}" was deleted while it was updated.`);
  return { ok: true, id } as const;
}

/** The connections of one connector that are made from values a person fills in. */
export function createDirectAuth(ctx: CoreContext, connector: CrmConnector, method: DirectMethod): DirectAuth {
  const { lifecycle } = ctx;
  const offer = { connector, method };
  return {
    create: (values) => lifecycle.run(() => create(ctx, offer, values)),
    update: (id, values) => lifecycle.run(() => update(ctx, offer, { id, values })),
  };
}
