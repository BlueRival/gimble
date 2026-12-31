import type { CrmConnector } from '@gimble/core';
import { describe, expect, test } from 'vitest';
import type { VersionFixtures } from '../../../src/testkit/fixtures.js';
import { faultsIn, versionOf } from '../../testkit/faults.js';
import { apiKeyConnector, httpConnector, keyFixture, signIn } from '../../testkit/http-connector.js';

describe('checks sign_in and limits', () => {
  const signInFaults = (given: VersionFixtures['signIn'], connector: CrmConnector) =>
    faultsIn(['sign_in', 'limits'], versionOf({ signIn: given }), connector);
  const both = () => {
    const base = httpConnector();
    const { key } = apiKeyConnector().auth;
    return { ...base, auth: { ...base.auth, ...(key && { key }) } };
  };

  test('pass a connector with two ways to sign in, each with its fixture', async () => {
    expect(await signInFaults({ ...signIn, key: keyFixture }, both())).toEqual([]);
  });

  test('fail a way to sign in without a fixture, and a fixture without a way to sign in', async () => {
    expect(await signInFaults(signIn, both())).toEqual([
      ['sign_in', 'Version "v1": the way to sign in "key" has no fixture sign-in/key.json.'],
    ]);
    expect(await signInFaults({ ...signIn, key: keyFixture }, httpConnector())).toEqual([
      ['sign_in', 'Version "v1": there is a fixture sign-in/key.json but no auth.key.'],
    ]);
  });

  test('fail a sign-in that the CRM refuses in the fixture', async () => {
    const refusedKey = { ...keyFixture, responses: [{ status: 401, body: {} }] };
    const [fault] = await signInFaults({ ...signIn, key: refusedKey }, both());
    expect(fault).toEqual(['sign_in', expect.stringContaining('The sign-in with key failed')]);
  });

  test('fail a limit rule for a kind of credentials that no sign-in gives', async () => {
    const rule = { kind: 'rate', scope: 'grant', limit: 20, windowMs: 2000, credentialKinds: ['api_key'] } as const;
    expect(await signInFaults(signIn, { ...httpConnector(), limits: [rule] })).toEqual([
      ['limits', 'Version "v1": a limit rule is for api_key credentials, which no sign-in gives.'],
    ]);
    expect(await signInFaults({ ...signIn, key: keyFixture }, { ...both(), limits: [rule] })).toEqual([]);
  });
});
