/** A mock connector that keeps every rule, and parts to break one rule at a time. */
import type { CrmConnector } from '@gimble/core';
import type {
  BrowserSignIn,
  ConnectorVersion,
  DirectSignIn,
  FieldFeature,
  FeatureOf,
  ObjectFeature,
  ObjectHandlers,
} from '@gimble/core/connector';

export const field = (changes: Partial<FieldFeature> = {}): FieldFeature => ({
  readable: true,
  writable: 'always',
  requiredOnCreate: false,
  clearable: true,
  ...changes,
});

/** Features that fit every object type. A mock names only the fields its test uses. */
export type MockFeature = ObjectFeature &
  FeatureOf<'user'> &
  FeatureOf<'organization'> &
  FeatureOf<'contact'> &
  FeatureOf<'lead'> &
  FeatureOf<'deal'> &
  FeatureOf<'pipeline'> &
  FeatureOf<'task'> &
  FeatureOf<'call'> &
  FeatureOf<'meeting'> &
  FeatureOf<'note'> &
  FeatureOf<'email'>;

export function features(changes: Partial<ObjectFeature> = {}): MockFeature {
  const given: ObjectFeature = {
    modifiedSince: 'reliable' as const,
    searchFields: ['name' as const],
    customFields: true,
    optimisticConcurrency: true,
    fields: {},
    deletion: 'recoverable' as const,
    ...changes,
  };
  const mock: MockFeature = JSON.parse(JSON.stringify(given));
  return mock;
}

export function mockVersion(changes: Partial<ConnectorVersion>): ConnectorVersion {
  return {
    features: {},
    objects: {},
    fields: { list: async () => ({ ok: true, value: { items: [] } }), settings: async () => ({ ok: true, value: {} }) },
    ...changes,
  };
}

export const failed = async () => ({
  ok: false as const,
  error: { code: 'internal' as const, message: 'Not used.', retryable: false },
});

export const oauth: BrowserSignIn = {
  fields: [],
  pkce: false,
  authorizationUrl: ({ state }) => ({ ok: true, value: `https://login.example.com/?state=${state}` }),
  exchange: failed,
};
export const key: DirectSignIn = {
  fields: [{ key: 'apiKey', label: 'API key', type: 'secret', required: true }],
  signIn: failed,
};
export const apply = () => ({});

export function mockConnector(changes: Partial<CrmConnector> = {}): CrmConnector {
  return {
    name: 'acme-crm',
    displayName: 'Acme CRM',
    allowedHosts: ['api.example.com'],
    limits: [],
    auth: { oauth, refresh: failed, apply },
    versions: { v1: mockVersion({}) },
    defaultVersion: 'v1',
    ...changes,
  };
}

export const types = [{ key: 'company', label: 'Company' }] as const;
const organizationFields = [
  'type',
  'name',
  'domain',
  'website',
  'industry',
  'description',
  'employeeCount',
  'annualRevenue',
  'parentOrganizationId',
  'ownerId',
  'emails',
  'phones',
  'addresses',
  'status',
];
export const organizations = (): NonNullable<ObjectHandlers['organization']> => ({
  get: failed,
  create: failed,
  update: failed,
  delete: failed,
  search: failed,
});
export const organizationFeatures = () =>
  features({
    fields: Object.fromEntries(organizationFields.map((name) => [name, field()])),
    searchFields: ['name'],
    types,
  });

export function version(changes: Partial<ConnectorVersion> = {}): ConnectorVersion {
  return mockVersion({
    features: { organization: organizationFeatures() },
    objects: { organization: organizations() },
    ...changes,
  });
}

export const connector = (changes: Partial<CrmConnector> = {}) =>
  mockConnector({ versions: { v1: version() }, ...changes });
