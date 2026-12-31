/** A mock connector that signs in and reads organizations over HTTP, for the checks that run fixtures. */
import {
  type Capabilities,
  Organization,
  type OrganizationCreate,
  type ErrorCode,
  FieldDefinition,
  type ListQuery,
} from '@gimble/core';
import { Credentials, SignedIn, TenantSettings } from '@gimble/core/connector';
import type { CallFixture, FixtureResponse, Fixtures, SignInFixture } from '../../src/testkit/fixtures.js';
import type { CallContext, Classifier, ConnectorVersion, FieldsContext, HttpRequest } from '@gimble/core/connector';
import { z } from 'zod';
import { apply, organizationFeatures, field, key, mockConnector, mockVersion, oauth, types } from './mock-connector.js';

const Token = z.strictObject({ access_token: z.string(), tenant: z.string() });
export const Vendor = z.strictObject({ id: z.string(), name: z.string() });

const codes: Readonly<Record<number, ErrorCode>> = { 401: 'auth_required', 404: 'not_found' };

/**
 * 2xx is a success, 401 a refused token, 404 not found, 429 a rate limit to retry after the seconds of its
 * `retry-after` header, and anything else a vendor fault.
 */
export const classify: Classifier = ({ status, headers }) => {
  if (status < 300) return { kind: 'ok' };
  const after = headers['retry-after'];
  if (status === 429) return { kind: 'retry', reason: 'rate_limited', ...(after && { afterMs: Number(after) * 1000 }) };
  const code = codes[status] ?? 'unavailable';
  return { kind: 'error', error: { code, message: 'The CRM refused the request.', retryable: false } };
};

export const request = (operation: string, url: string): HttpRequest => ({
  method: 'GET',
  url,
  operation,
  retrySafe: true,
  auth: 'grant',
});

export async function getOrganization({ http }: CallContext, id: string) {
  const got = await http.json(
    request('organization.get', `https://api.example.com/organizations/${id}`),
    Vendor,
    classify,
  );
  if (!got.ok) return got;
  const { id: vendorId, name } = got.value.value;
  const record = {
    id: vendorId,
    type: 'company',
    name,
    emails: [],
    phones: [],
    addresses: [],
    status: 'active',
    customFields: {},
  };
  const value = Organization.parse(record);
  return { ok: true as const, value };
}

const Listed = z.strictObject({ items: z.array(Vendor), next: z.string().optional() });

export const toOrganization = ({ id, name }: z.infer<typeof Vendor>) =>
  Organization.parse({
    id,
    type: 'company',
    name,
    emails: [],
    phones: [],
    addresses: [],
    status: 'active',
    customFields: {},
  });

/** Lists organizations; `next` in the response is the cursor of the next page, sent back as the query `after`. */
export async function listOrganizations({ http }: CallContext, { cursor }: ListQuery) {
  const page = request('organization.list', 'https://api.example.com/organizations');
  const query = cursor === undefined ? {} : { query: { after: cursor } };
  const got = await http.json({ ...page, ...query }, Listed, classify);
  if (!got.ok) return got;
  const { items, next } = got.value.value;
  const nextCursor = next === undefined ? {} : { nextCursor: next };
  return { ok: true as const, value: { items: items.map(toOrganization), ...nextCursor } };
}

/** Creates an organization with a JSON body of its name. */
export async function createOrganization({ http }: CallContext, { name }: OrganizationCreate) {
  const post = { method: 'POST' as const, retrySafe: false };
  const made = { ...request('organization.create', 'https://api.example.com/organizations'), ...post };
  const got = await http.json({ ...made, body: { kind: 'json', value: { name } } }, Vendor, classify);
  return got.ok ? { ok: true as const, value: toOrganization(got.value.value) } : got;
}

const read = async <T>({ http }: CallContext | FieldsContext, operation: string, schema: z.ZodType<T>) => {
  const got = await http.json(request(operation, `https://api.example.com/${operation}`), schema, classify);
  return got.ok ? { ok: true as const, value: got.value.value } : got;
};

// What the connector reads of an organization and what it writes: the name, plus the fields every organization holds.
const unwritable = { ...field(), writable: 'never' as const };
const used = {
  name: field(),
  type: field({ writable: 'create_only' }),
  emails: unwritable,
  phones: unwritable,
  addresses: unwritable,
  status: unwritable,
};
const unused = Object.keys(organizationFeatures().fields).map((name) => [name, { ...unwritable, readable: false }]);

/** What organizations support with get, list and create only. */
export const readCreate = {
  modifiedSince: 'reliable' as const,
  searchFields: [],
  customFields: true,
  optimisticConcurrency: false,
  types,
  fields: { ...Object.fromEntries(unused), ...used },
};

export function httpVersion(changes: Partial<ConnectorVersion> = {}): ConnectorVersion {
  return mockVersion({
    fields: {
      list: async (ctx, objectType) => {
        const got = await read(ctx, `fields/${objectType}`, z.array(FieldDefinition));
        return got.ok ? { ok: true as const, value: { items: got.value } } : got;
      },
      settings: (ctx) => read(ctx, 'settings', TenantSettings),
    },
    features: { organization: readCreate },
    objects: { organization: { get: getOrganization, list: listOrganizations, create: createOrganization } },
    ...changes,
  });
}

const Plan = z.strictObject({ modifiedSince: z.enum(['reliable', 'best_effort', 'none']) });

/** `httpConnector` with a `narrow` that reads how far `modifiedSince` reaches on the connection. */
export function narrowingConnector() {
  return httpConnector({
    narrow: async (ctx, features) => {
      const got = await read(ctx, 'plan', Plan);
      if (!got.ok) return got;
      const { organization } = features;
      const narrowed =
        organization === undefined ? features : { ...features, organization: { ...organization, ...got.value } };
      return { ok: true, value: narrowed };
    },
  });
}

export function httpConnector(changes: Partial<ConnectorVersion> = {}) {
  return mockConnector({
    auth: {
      apply,
      oauth: {
        ...oauth,
        exchange: async ({ http }, { returned: { code = '' } }) => {
          const token = request('token', 'https://api.example.com/token');
          const got = await http.json({ ...token, method: 'POST', auth: 'none', query: { code } }, Token, classify);
          if (!got.ok) return got;
          const { access_token: accessToken, tenant } = got.value.value;
          const credentials = { kind: 'oauth', accessToken, refreshToken: 'refresh-0', attributes: {} };
          const signedIn = { credentials, tenant: { tenantId: tenant, name: 'Example Ltd', attributes: {} } };
          return { ok: true, value: SignedIn.parse(signedIn) };
        },
      },
      refresh: async ({ http }) => {
        const token = request('token', 'https://api.example.com/token');
        const got = await http.json({ ...token, method: 'POST', auth: 'none' }, Token, classify);
        if (!got.ok) return got;
        const credentials = { kind: 'oauth', accessToken: got.value.value.access_token, attributes: {} };
        return { ok: true, value: Credentials.parse(credentials) };
      },
    },
    versions: { v1: httpVersion(changes) },
  });
}

export const source = 'https://developer.example.com/docs';
/** The sign-in that `httpConnector` makes, and what the CRM answers. */
export const oauthFixture: SignInFixture = {
  source,
  returned: { code: 'c-1' },
  responses: [{ status: 200, body: { access_token: 'a-1', tenant: 't-1' } }],
};
export const signIn = { oauth: oauthFixture };
export const organization: FixtureResponse = { status: 200, body: { id: 'c-1', name: 'Example Ltd' } };

/** A fixture that gets organization c-1. */
export const getFixture = (responses: readonly FixtureResponse[], expect: CallFixture['expect'] = { ok: true }) =>
  ({ source, operation: 'get', input: { id: 'c-1' }, responses, expect }) satisfies CallFixture;

/** The custom fields of organizations that `httpConnector` reads: none. */
export const noFields = { source, responses: [{ status: 200, body: [] }], definitions: [] };
const listed = { status: 200, body: { items: [{ id: 'c-1', name: 'Example Ltd' }] } };
const calls = {
  get: getFixture([organization]),
  list: { source, operation: 'list', input: {}, responses: [listed], expect: { ok: true } },
  create: {
    source,
    operation: 'create',
    input: { name: 'Example Ltd', type: 'company' },
    responses: [organization],
    expect: { ok: true },
  },
} satisfies Record<string, CallFixture>;
/** Fixtures that `httpConnector` meets: one version that signs in and uses each operation it lists on organizations. */
export const httpVersionFixtures = { calls: { organization: calls }, fields: { organization: noFields }, signIn };
export const httpFixtures: Fixtures = { v1: httpVersionFixtures };

/** The capabilities `narrowingConnector` gives when its plan answers `modifiedSince: 'none'`. */
const narrowed: Capabilities = {
  objects: { organization: { ...readCreate, modifiedSince: 'none', operations: ['list', 'get', 'create'] } },
};
/** What `narrowingConnector` reads in `narrow`, and the capabilities it must give. */
const plan = { status: 200, body: { modifiedSince: 'none' } };
export const capabilities = { source, responses: [plan], capabilities: narrowed };

/** A connector that signs in with an API key, which it checks with one request. */
export function apiKeyConnector() {
  return mockConnector({
    auth: {
      apply,
      key: {
        ...key,
        signIn: async ({ http }, { apiKey }) => {
          const checked = await http.text({ ...request('me', 'https://api.example.com/me'), auth: 'none' }, classify);
          if (!checked.ok) return checked;
          const credentials = { kind: 'api_key', apiKey, attributes: {} };
          return { ok: true, value: SignedIn.parse({ credentials, tenant: { tenantId: 't-1', attributes: {} } }) };
        },
      },
    },
    versions: { v1: httpVersion() },
  });
}

/** The sign-in of `apiKeyConnector`. */
export const keyFixture: SignInFixture = {
  source,
  values: { apiKey: 'k-1' },
  responses: [{ status: 200, body: 'me' }],
};
