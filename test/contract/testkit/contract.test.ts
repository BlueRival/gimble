import { describe, expect, test } from 'vitest';
import { contractChecks } from '../../../src/testkit.js';
import { runConnectorContract } from '../../../src/testkit/contract.js';
import { fixtureChecks } from '../../../src/testkit/fixture-checks.js';
import type { CallFixture, Fixtures } from '../../../src/testkit/fixtures.js';
import {
  organization,
  getFixture,
  httpConnector,
  httpFixtures,
  httpVersionFixtures,
} from '../../testkit/http-connector.js';
import { organizations, connector, version } from '../../testkit/mock-connector.js';

const call = (operation: CallFixture['operation']): CallFixture => ({
  source: 'https://developer.example.com/docs/organizations',
  operation,
  responses: [{ status: 200, body: {} }],
  expect: { ok: true },
});
const fixtures: Fixtures = { v1: { calls: { organization: { get: call('get') } }, fields: {}, signIn: {} } };
const run = (target = connector(), given = fixtures) => runConnectorContract({ connector: target, fixtures: given });
/** The failing entries, without those of the checks that run fixtures, which their own tests cover. */
const failures = async (target = connector(), given = fixtures) =>
  (await run(target, given)).flatMap((result) =>
    result.passed ||
    fixtureChecks.some((check) => check === result.check) ||
    result.message.includes('no fixture sign-in/')
      ? []
      : [result],
  );

describe('runConnectorContract', () => {
  test('passes every check of a connector that keeps every rule, one entry per check', async () => {
    const report = await run(httpConnector(), httpFixtures);
    expect(report.map(({ check }) => check)).toEqual([
      'profile',
      'versions',
      'features',
      'fields',
      'deletion',
      'search',
      'sign_in',
      'concurrency',
      'fixtures',
      'limits',
      'read',
      'errors',
      'pages',
      'request',
      'refresh',
      'rate_limit',
      'custom_fields',
      'hosts',
      'client',
      'vendor_leak',
      'agreement',
    ]);
    expect(report.map(({ check }) => check)).toEqual(contractChecks);
    expect(report.every(({ passed }) => passed)).toBe(true);
  });

  test('reports each connector fault as a failing entry with its version and object', async () => {
    expect(await failures(connector({ versions: { v1: version({ features: {} }) } }))).toEqual([
      {
        check: 'features',
        version: 'v1',
        objectType: 'organization',
        passed: false,
        message: 'Version "v1", organization: it has handlers but no features.',
      },
    ]);
  });

  test('reports a fixture version that the connector does not have', async () => {
    const message = 'The fixtures have version "v9", which the connector does not.';
    const given: Fixtures = { ...fixtures, v9: { calls: {}, fields: {}, signIn: {} } };
    expect(await failures(connector(), given)).toEqual([{ check: 'fixtures', version: 'v9', passed: false, message }]);
  });

  test('reports fixtures for an object without handlers, and a call to an operation without a handler', async () => {
    const { search: _gone, ...noSearch } = organizations();
    const target = connector({ versions: { v1: version({ objects: { organization: noSearch }, features: {} }) } });
    const given: Fixtures = {
      v1: {
        calls: { organization: { find: call('search') }, contact: { get: call('get') } },
        fields: { deal: { ...call('get'), definitions: [] } },
        signIn: {},
      },
    };
    const messages = (await failures(target, given)).filter(({ check }) => check === 'fixtures');
    expect(messages.map(({ objectType }) => objectType)).toEqual(['organization', 'contact', 'deal']);
    expect(messages.map(({ message }) => message)).toEqual([
      'Version "v1", organization: the case "find" calls search, which has no handler.',
      'Version "v1", contact: there are fixtures but no handlers.',
      'Version "v1", deal: there are fixtures but no handlers.',
    ]);
  });

  test('reports a case whose record differs between two versions', async () => {
    const base = httpConnector();
    const { v1 = version() } = base.versions;
    const twice = { ...base, versions: { v1, v2: v1 } };
    const other = { ...organization, body: { id: 'c-2', name: 'Example Ltd' } };
    const changed = { ...httpVersionFixtures.calls.organization, get: getFixture([other]) };
    const report = await run(twice, {
      v1: httpVersionFixtures,
      v2: { ...httpVersionFixtures, calls: { organization: changed } },
    });
    const message =
      'Version "v2", organization case "get": its record\'s id should be "c-1", as in version "v1", and was "c-2".';
    expect(report.filter(({ passed }) => !passed)).toEqual([
      { check: 'agreement', version: 'v2', objectType: 'organization', passed: false, message },
    ]);
  });
});
