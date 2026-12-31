import { describe, expect, it } from 'vitest';
import { checkConnector } from '../../../src/testkit/connector-check.js';
import {
  apply,
  organizations,
  organizationFeatures,
  connector,
  features,
  field,
  key,
  version,
} from '../../testkit/mock-connector.js';

const checksOf = (faults: readonly { check: string }[]) => faults.map(({ check }) => check);

const inOrganization = { version: 'v1', objectType: 'organization' } as const;
const prefix = 'Version "v1", organization: ';

describe('checkConnector', () => {
  it('finds nothing wrong with a connector that keeps every rule', () => {
    expect(checkConnector(connector())).toEqual([]);
  });

  it('reports a profile that fails its schema, such as a host that is not a host name', () => {
    const bad = connector({ allowedHosts: ['https://api.example.com'] });
    expect(checksOf(checkConnector(bad))).toEqual(['profile']);
  });

  it('reports no versions, and a default version that is not one of them', () => {
    expect(checksOf(checkConnector(connector({ versions: {} })))).toContain('versions');
    expect(checkConnector(connector({ defaultVersion: 'v9' }))).toEqual([
      { check: 'versions', message: 'The default version "v9" is not one of the versions.' },
    ]);
  });

  it('reports an object with handlers and no features, and one with features and no handlers', () => {
    const noFeatures = version({ features: {} });
    const noHandlers = version({ objects: {} });
    expect(checkConnector(connector({ versions: { v1: noFeatures } }))).toEqual([
      { ...inOrganization, check: 'features', message: 'Version "v1", organization: it has handlers but no features.' },
    ]);
    expect(checksOf(checkConnector(connector({ versions: { v1: noHandlers } })))).toEqual(['features']);
  });

  it('reports each unified field the features leave out and each name that is not a unified field', () => {
    const { annualRevenue: _left, ...fields } = organizationFeatures().fields;
    const organization = features({ ...organizationFeatures(), fields: { ...fields, size: field() } });
    const wrong = version({ features: { organization } });
    expect(checkConnector(connector({ versions: { v1: wrong } }))).toEqual([
      { ...inOrganization, check: 'fields', message: `${prefix}the features leave out the field "annualRevenue".` },
      {
        ...inOrganization,
        check: 'fields',
        message: `${prefix}the features name "size", which is not a unified field.`,
      },
    ]);
  });

  it('reports a field written through a name that is not a unified field of the object', () => {
    const organization = features({
      ...organizationFeatures(),
      fields: { ...organizationFeatures().fields, name: field({ writtenThrough: 'size' }) },
    });
    const wrong = version({ features: { organization } });
    expect(checkConnector(connector({ versions: { v1: wrong } }))).toEqual([
      {
        ...inOrganization,
        check: 'fields',
        message: `${prefix}the field "name" is written through "size", which is not a unified field.`,
      },
    ]);
  });

  it('reports a delete handler without a deletion kind, and the reverse', () => {
    const { delete: _gone, ...noDelete } = organizations();
    const { deletion: _kind, ...withoutDeletion } = organizationFeatures();
    const withoutKind = version({ features: { organization: withoutDeletion } });
    expect(checksOf(checkConnector(connector({ versions: { v1: withoutKind } })))).toEqual(['deletion']);
    expect(
      checksOf(checkConnector(connector({ versions: { v1: version({ objects: { organization: noDelete } }) } }))),
    ).toEqual(['deletion']);
  });

  it('reports search fields without a search handler, and the reverse', () => {
    const { search: _gone, ...noSearch } = organizations();
    const noFields = version({ features: { organization: { ...organizationFeatures(), searchFields: [] } } });
    expect(checksOf(checkConnector(connector({ versions: { v1: noFields } })))).toEqual(['search']);
    expect(
      checksOf(checkConnector(connector({ versions: { v1: version({ objects: { organization: noSearch } }) } }))),
    ).toEqual(['search']);
  });

  it('reports a connector without a way to sign in, and two fields with one key', () => {
    expect(checkConnector(connector({ auth: { apply } }))).toEqual([
      { check: 'sign_in', message: 'The connector has no way to sign in.' },
    ]);
    const twice = { ...key, fields: [...key.fields, ...key.fields] };
    expect(checkConnector(connector({ auth: { apply, key: twice } }))).toEqual([
      { check: 'sign_in', message: 'auth.key has two fields named "apiKey".' },
    ]);
  });

  it('reports optimistic concurrency on an object that cannot be updated', () => {
    const { update: _gone, ...noUpdate } = organizations();
    expect(
      checksOf(checkConnector(connector({ versions: { v1: version({ objects: { organization: noUpdate } }) } }))),
    ).toEqual(['concurrency']);
  });

  it('checks every version, and names the version in each fault', () => {
    const broken = version({ features: {} });
    const faults = checkConnector(connector({ versions: { v1: version(), v2: broken } }));
    expect(faults.map(({ message }) => message)).toEqual([
      'Version "v2", organization: it has handlers but no features.',
    ]);
  });
});
