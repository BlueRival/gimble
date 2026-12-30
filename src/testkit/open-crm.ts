import type { AuthMethod, Crm, CrmConnector, Core, Logger } from '../index.js';
import type { Clock } from '../connector.js';
import { assemble } from '../core/create-core.js';
import type { SignInFixture } from './fixtures.js';
import { memoryStorage } from './memory-storage.js';
import { mockTransport } from './mock-transport.js';

/** What `openCrm` needs: the connector as `fixtureConnector` marks it, and the network and clock to use. */
export interface OpenInput {
  readonly connector: CrmConnector;
  readonly method: AuthMethod;
  readonly signIn: SignInFixture | undefined;
  readonly fetch: typeof globalThis.fetch;
  readonly clock: Clock;
}

interface Failed {
  readonly ok: false;
  readonly message: string;
}

/** An open connection, and the function that stops the core it belongs to. */
export type Opened = { readonly ok: true; readonly crm: Crm; readonly close: () => Promise<void> } | Failed;

const userId = 'user-1';
const encryptionKey = Buffer.alloc(32, 7).toString('base64');

/** A clock for the upkeep of a core whose upkeep has nothing to do. It never wakes, so it does not move the time. */
const stillClock = ({ now }: Clock): Clock => ({
  now,
  sleep: async (_ms, signal) =>
    new Promise((resolve) => {
      signal?.addEventListener('abort', () => {
        resolve();
      });
    }),
});

/** Keeps the last thing the core told the operator, which is why a sign-in failed. */
function lastLogged() {
  const told = { reason: '' };
  const note: Logger['warn'] = (_event, { errorCode, vendorMessage }) => {
    told.reason = [errorCode, vendorMessage].filter((part) => part !== undefined).join(': ');
  };
  const logger: Logger = { debug: note, info: () => undefined, warn: note, error: note };
  return { told, logger };
}

type SignedIn = { readonly ok: true; readonly id: string } | Failed;

interface Parts extends Pick<OpenInput, 'connector' | 'method' | 'signIn'> {
  readonly core: Core;
  readonly browser: Pick<ReturnType<typeof mockTransport>, 'start' | 'comeBack'>;
}

/** Goes the way of a browser: from the application to the CRM, and back with what the CRM gives it. */
async function throughBrowser({ connector: { name }, core, signIn, browser }: Parts): Promise<SignedIn> {
  const pages = { successUrl: 'https://app.example.com/done', failureUrl: 'https://app.example.com/failed' };
  const { values = {}, returned = {} } = signIn ?? {};
  const { id } = await core.connector(name).auth.oauth.create({ userId, ...pages, values });
  const started = await browser.start({ connector: name, id, userId });
  const state = 'url' in started ? new URL(started.url).searchParams.get('state') : null;
  if (state === null) return { ok: false, message: 'The address of the sign-in page has no query parameter state.' };
  const ended = await browser.comeBack({ connector: name, userId, values: { ...returned, state } });
  if ('url' in ended && ended.url === pages.successUrl) return { ok: true, id };
  return { ok: false, message: 'The CRM sent the browser back and no connection came of it.' };
}

async function signInWith(parts: Parts): Promise<SignedIn> {
  const { connector, core, method, signIn } = parts;
  if (method === 'oauth') return throughBrowser(parts);
  const stored = await core.connector(connector.name).auth[method].create(signIn?.values ?? {});
  if (stored.ok) return stored;
  return { ok: false, message: stored.issues.map(({ path, message }) => `${path}: ${message}`).join(' ') };
}

/** Signs in and opens the connection on a core that runs, and stops the core when that fails. */
async function opened(parts: Parts, told: { readonly reason: string }): Promise<Opened> {
  const { core, connector, method } = parts;
  try {
    const signed = await signInWith(parts);
    const close = () => core.stop();
    if (signed.ok) return { ok: true, crm: await core.connector(connector.name).connect(signed.id), close };
    await close();
    const reason = told.reason === '' ? '' : ` (${told.reason})`;
    return { ok: false, message: `The sign-in with ${method} failed: ${signed.message}${reason}` };
  } catch (error) {
    await core.stop();
    throw error;
  }
}

/** Opens a connection the way an application does: a core with the connector, a sign-in, then `connect`. */
export async function openCrm(input: OpenInput): Promise<Opened> {
  const { connector, fetch, clock } = input;
  const { told, logger } = lastLogged();
  const { transport, ...browser } = mockTransport();
  const { storage } = memoryStorage();
  const outside = { fetch, clock, upkeepClock: stillClock(clock) };
  try {
    const core = assemble({ encryptionKey, storage, transport, connectors: [connector], logger }, outside);
    await core.start();
    return await opened({ ...input, core, browser }, told);
  } catch (error) {
    return {
      ok: false,
      message: `The connection did not open: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
