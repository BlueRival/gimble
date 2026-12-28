import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { ConnectorAuth, ConnectorManifest, ConnectorSetup, ObjectHandlers } from '../../src/contract/connector.js';
import { fail } from '../../src/contract/outcome.js';
import { Instant, TenantId } from '../../src/model/primitives.js';
import { type Caller, createServer, type Server, type ServerInput } from '../../src/server.js';
import { fakeClock } from '../../src/testkit/fake-clock.js';
import { memoryStorage } from './memory-storage.js';
import { mockConnector, mockFeatures, mockVersion } from './mock-connector.js';

export const publicUrl = 'https://app.example.com/crm';
export const [pat, eve, other]: readonly Caller[] = [
  { user: 'pat', group: 'acme' },
  { user: 'eve', group: 'acme' },
  { user: 'pat', group: 'globex' },
];
export const hourMs = 3_600_000;
const Shown = z.looseObject({
  kind: z.string().optional(),
  setupId: z.string().default(''),
  code: z.string().optional(),
  connectionId: z.string().default(''),
});

/** A CRM whose codes and refresh tokens each work once. */
function vendor(clock: { now: () => number }, accounts: readonly string[]) {
  const used = new Set<string>();
  const count = { codes: 0, refreshes: 0, refused: 0, revoked: 0 };
  let made = 0;
  let ended = false;
  const issue = (secret: string) => {
    if (used.has(secret) || ended) {
      count.refused += 1;
      return fail('auth_required', 'Used before.');
    }
    used.add(secret);
    made += 1;
    const accessTokenExpiresAt = Instant.parse(new Date(clock.now() + hourMs / 2).toISOString());
    const tokens = {
      accessToken: `access-${String(made)}`,
      refreshToken: `refresh-${String(made)}`,
      accessTokenExpiresAt,
    };
    return { ok: true, value: { kind: 'oauth', ...tokens, attributes: {} } } as const;
  };
  const auth: ConnectorAuth = {
    apply: () => ({}),
    authorizationUrl: ({ state }) => `https://login.example.com/?state=${state}`,
    exchange: async (_ctx, { callbackParams }) => {
      count.codes += 1;
      const credentials = issue(callbackParams['code'] ?? '');
      if (!credentials.ok) return credentials;
      const tenants = accounts.map((id) => ({ tenantId: TenantId.parse(id), name: `Account ${id}`, attributes: {} }));
      return { ok: true, value: { credentials: credentials.value, tenants } };
    },
    refresh: async (_ctx, credentials) => {
      count.refreshes += 1;
      return Promise.resolve(issue(credentials.kind === 'oauth' ? (credentials.refreshToken ?? '') : ''));
    },
    revoke: async () => {
      count.revoked += 1;
      return Promise.resolve(ended ? fail('unavailable', 'Down.') : { ok: true as const, value: undefined });
    },
  };
  return {
    auth,
    count,
    /** Makes the CRM refuse every sign-in and refresh, until it is told otherwise. */
    end: (over = true) => {
      ended = over;
    },
  };
}

interface Parts {
  readonly accounts?: readonly string[];
  readonly setup?: Partial<ConnectorSetup>;
  readonly auth?: Partial<ConnectorAuth>;
  readonly locks?: boolean;
  readonly company?: ObjectHandlers['company'];
  readonly limits?: ConnectorManifest['limits'];
  readonly input?: Partial<ServerInput>;
}

/** What a browser does with a server. */
function browserOf(a: Server) {
  const send = async (
    method: string,
    path: string,
    { body, caller = pat, origin = 'https://app.example.com' }: Sent,
  ) => {
    const headers = { origin };
    const request = new Request(publicUrl + path, { method, headers, ...(body && { body: JSON.stringify(body) }) });
    return a.handle(request, caller);
  };
  const shown = async (method: string, path: string, sent: Sent = {}) =>
    Shown.parse(await (await send(method, path, sent)).json());
  const back = async (state: string, code: string, { on = a, caller = pat }: { on?: Server; caller?: Caller } = {}) => {
    const got = await on.handle(new Request(`${publicUrl}/callback?state=${state}&code=${code}`), caller);
    return new URL(got.headers.get('location') ?? '').searchParams;
  };
  const signIn = async (code: string, body: object = { target: 'crm' }) => {
    const { setupId } = await shown('POST', '/setups', { body });
    return (await back(setupId, code)).get('connection') ?? '';
  };
  return { back, send, shown, signIn };
}

/** Two servers of one application, in front of one storage and one CRM. */
export function world({ accounts = ['t-1'], setup, auth: ownAuth, locks = true, input, ...crm }: Parts = {}) {
  const clock = fakeClock();
  const { auth, count, end } = vendor(clock, accounts);
  const { rows, storage } = memoryStorage({ locks });
  const { company = { get: async () => fail('not_found', 'No such record.') }, limits = [] } = crm;
  const versions = { v2: mockVersion({ features: mockFeatures('company'), objects: { company } }) };
  const connector = mockConnector({
    auth: { ...auth, ...ownAuth },
    versions,
    manifest: { limits },
    setup: { ...mockConnector().configure({}).setup, ...setup },
  });
  const target = async (name: string) => Promise.resolve(name === 'crm' ? { connector, options: {} } : undefined);
  const settings = { publicUrl, returnTo: 'https://app.example.com/settings?tab=crm', storage, target, clock };
  const keys = [randomBytes(32)];
  const running = (more: Partial<ServerInput> = {}) => createServer({ ...settings, keys, ...input, ...more });
  /** A server that does no upkeep by itself, so that a test says when. */
  const server = (more: Partial<ServerInput> = {}) => {
    const made = running(more);
    void made.close();
    return made;
  };
  const [a, b] = [server(), server()];
  return { ...browserOf(a), a, b, clock, count, end, keys, rows, running, server, storage, target };
}

interface Sent {
  readonly body?: object;
  readonly caller?: Caller;
  readonly origin?: string;
}

/** Uses a connection, and gives the code of how that ended. */
export async function use(app: Server, connectionId: string, group = 'acme') {
  const opened = await app.open({ group, connectionId });
  if (!opened.ok) return opened.error.code;
  const got = await opened.value.companies.get('1');
  await opened.value.close();
  return got.ok ? 'ok' : got.error.code;
}
// The mock CRM has no records, so a call that reached it gives not_found with a refresh counted.
export const worked = 'not_found';
