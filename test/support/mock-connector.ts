import type { ConnectorVersion, CrmConnector, ObjectFeatures } from '../../src/contract/connector.js';
import { features } from '../samples/features.js';

/** One version of the API of an invented vendor. It has no objects and no fields until `changes` adds them. */
export function mockVersion(changes: Partial<ConnectorVersion> = {}): ConnectorVersion {
  return {
    features: {},
    objects: {},
    fields: {
      list: async () => ({ ok: true, value: { items: [] } }),
      settings: async () => ({ ok: true, value: {} }),
    },
    ...changes,
  };
}

/** The same features for each of the objects. */
export function mockFeatures(...objectTypes: readonly (keyof ObjectFeatures)[]): ObjectFeatures {
  return Object.fromEntries(objectTypes.map((objectType) => [objectType, features()]));
}

/** A connector for an invented vendor. Its functions are the ones a test gives it. It has no way to sign in. */
export function mockConnector(changes: Partial<CrmConnector> = {}): CrmConnector {
  return {
    name: 'acme-crm',
    displayName: 'Acme CRM',
    allowedHosts: ['api.example.com'],
    limits: [],
    auth: {
      apply: (credentials) => ({
        headers: { authorization: credentials.kind === 'oauth' ? credentials.accessToken : credentials.apiKey },
      }),
    },
    versions: { v2: mockVersion() },
    defaultVersion: 'v2',
    ...changes,
  };
}
