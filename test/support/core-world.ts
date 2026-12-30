import type { AuthContext, ConnectorAuth, CrmConnector } from '../../src/contract/connector.js';
import { fail, type Outcome } from '../../src/contract/outcome.js';
import type { CredentialStore, Storage } from '../../src/contract/storage.js';
import type { CoreInput } from '../../src/core/api.js';
import { assemble } from '../../src/core/create-core.js';
import { Credentials, SignedIn } from '../../src/model/connection.js';
import type { InputField } from '../../src/model/input.js';
import { fakeClock, json, mockFetch } from '@gimble/core/testkit';
import { memoryStorage } from '../../src/testkit/memory-storage.js';
import { mockTransport } from '../../src/testkit/mock-transport.js';
import { deal } from '../samples/deals.js';
import { mockConnector, mockFeatures, mockVersion } from './mock-connector.js';
import { mockLogger } from './mock-logger.js';

export const encryptionKey = Buffer.alloc(32, 1).toString('base64');
export const pages = { successUrl: 'https://app.example.com/ok?tab=1', failureUrl: 'https://app.example.com/no' };
export const hourMs = 3_600_000;
export const dayMs = 24 * hourMs;

const keyField: InputField = { key: 'apiKey', label: 'API key', type: 'secret', required: true };

const oauth = (number: number) =>
  Credentials.parse({
    kind: 'oauth',
    accessToken: `access-${String(number)}`,
    refreshToken: `refresh-${String(number)}`,
    attributes: {},
  });

const signedIn = (credentials: Credentials) =>
  SignedIn.parse({ credentials, tenant: { tenantId: 't-1', name: 'Example Ltd', attributes: {} } });

/** A clock for the upkeep. `round` ends its wait and resolves when it waits again, which is after one round. */
function roundClock(now: () => number) {
  let wake: () => void = () => undefined;
  let asleep = Promise.withResolvers<undefined>();
  const sleep = async (_ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve) => {
      wake = resolve;
      signal?.addEventListener('abort', () => {
        resolve();
      });
      asleep.resolve(undefined);
    });
  const round = async () => {
    await asleep.promise;
    asleep = Promise.withResolvers<undefined>();
    wake();
    await asleep.promise;
  };
  return { clock: { now, sleep }, round };
}

/** What a sign-in, a refresh or a revoke of the connector was asked to do. */
interface Asked {
  readonly exchanged: Parameters<NonNullable<ConnectorAuth['oauth']>['exchange']>[1][];
  readonly refreshed: Credentials[];
  readonly revoked: Credentials[];
}

/**
 * A connector with a sign-in in the browser and one with a key. It gives access-1, access-2 and so on. The key "wrong"
 * is refused, and the key "later" cannot be checked now.
 */
export function signInConnector(changes: Partial<CrmConnector> = {}, auth: Partial<ConnectorAuth> = {}) {
  const asked: Asked = { exchanged: [], refreshed: [], revoked: [] };
  let made = 0;
  const next = () => {
    made += 1;
    return oauth(made);
  };
  const connector = mockConnector({
    versions: {
      v2: mockVersion({
        features: mockFeatures('deal'),
        objects: { deal: { get: async () => ({ ok: true, value: deal() }) } },
      }),
    },
    ...changes,
    auth: {
      ...mockConnector().auth,
      oauth: {
        fields: [],
        pkce: true,
        authorizationUrl: ({ returnUrl, state, pkceChallenge = '' }) => {
          const query = new URLSearchParams({ returnUrl, state, pkceChallenge });
          return { ok: true, value: `https://login.example.com/?${query.toString()}` };
        },
        exchange: async (_ctx, input) => {
          asked.exchanged.push(input);
          if (input.returned['code'] !== 'good') return fail('auth_required', 'This code is not valid.');
          return { ok: true, value: signedIn(next()) };
        },
      },
      key: {
        fields: [keyField],
        signIn: async (_ctx, { apiKey = '' }) => {
          if (apiKey === 'wrong') return fail('auth_required', 'The CRM does not know this key.');
          if (apiKey === 'later') return fail('unavailable', 'The CRM is down.', { retryable: true });
          return { ok: true, value: signedIn(Credentials.parse({ kind: 'api_key', apiKey, attributes: {} })) };
        },
      },
      refresh: async (_ctx: AuthContext, credentials): Promise<Outcome<Credentials>> => {
        asked.refreshed.push(credentials);
        return { ok: true, value: next() };
      },
      revoke: async (_ctx, credentials) => {
        asked.revoked.push(credentials);
        return { ok: true, value: undefined };
      },
      ...auth,
    },
  });
  return { connector, asked };
}

interface Parts extends Partial<CoreInput> {
  readonly answer?: Parameters<typeof mockFetch>[0];
  /** The storage of another world, as two processes share one. */
  readonly shared?: ReturnType<typeof memoryStorage>;
}

/** The storage of `shared` with some of its functions replaced. */
export function storageWith(shared: ReturnType<typeof memoryStorage>, changes: Partial<CredentialStore>): Storage {
  const store = { ...shared.storage.credentials(), ...changes };
  return { ...shared.storage, credentials: () => store };
}

/** A core that runs, with a storage in memory, a browser and the connectors of a test. */
export async function coreWorld({ answer = () => json(200, {}), shared = memoryStorage(), ...input }: Parts = {}) {
  const { connector, asked } = signInConnector();
  const [clock, web, log] = [fakeClock(), mockFetch(answer), mockLogger()];
  const upkeep = roundClock(clock.now);
  const { transport, ...browser } = mockTransport();
  const core = assemble(
    { encryptionKey, storage: shared.storage, transport, connectors: [connector], logger: log.logger, ...input },
    { clock, fetch: web.fetch, upkeepClock: upkeep.clock },
  );
  await core.start();
  const { name } = input.connectors?.[0] ?? connector;
  const own = core.connector(name);

  /** Starts a sign-in and gives the values that the CRM must send back with the code. */
  const begin = async (changes: Partial<Parameters<typeof own.auth.oauth.create>[0]> = {}) => {
    const { id } = await own.auth.oauth.create({ userId: 'user-1', ...pages, ...changes });
    const next = await browser.start({ connector: name, id, userId: changes.userId ?? 'user-1' });
    const state = 'url' in next ? (new URL(next.url).searchParams.get('state') ?? '') : '';
    return { id, state };
  };
  const comeBack = async (values: Readonly<Record<string, string>>, userId: string | number = 'user-1') =>
    browser.comeBack({ connector: name, userId, values });
  /** Signs in through the browser and gives the id of the connection. */
  const signIn = async (replace?: string) => {
    const { id, state } = await begin(replace === undefined ? {} : { replace });
    await comeBack({ state, code: 'good' });
    return id;
  };
  /** Lets one round of the upkeep run, and waits until it is over. */
  const { round } = upkeep;
  return { core, own, asked, clock, web, log, browser, begin, comeBack, signIn, round, storage: shared };
}
