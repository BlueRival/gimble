import { Credentials, fail, SignedIn } from '@gimble/core/connector';
import type { CrmConnector } from '@gimble/core';
import type { DirectSignIn } from '@gimble/core/connector';
import { describe, expect, test, vi } from 'vitest';
import type { SignInFixture } from '../../../src/testkit/fixtures.js';
import { openCrm } from '../../../src/testkit/open-crm.js';
import { replayClock } from '../../../src/testkit/replay-clock.js';
import {
  apply,
  organizationFeatures,
  failed,
  key,
  mockConnector,
  mockVersion,
  oauth,
} from '../../testkit/mock-connector.js';

const signedIn = (expiresAt?: string) =>
  SignedIn.parse({
    credentials: {
      kind: 'oauth',
      accessToken: 'a-1',
      refreshToken: 'r-1',
      attributes: {},
      ...(expiresAt === undefined ? {} : { accessTokenExpiresAt: expiresAt }),
    },
    tenant: { tenantId: 't-1', attributes: {} },
  });

/** A connector whose two ways to sign in give `result`. */
function connectorFor(result: SignedIn, changes: Partial<CrmConnector['auth']> = {}) {
  const exchange = vi.fn<typeof oauth.exchange>(async () => ({ ok: true, value: result }));
  const signIn = vi.fn<DirectSignIn['signIn']>(async () => ({ ok: true, value: result }));
  const refresh = vi.fn(async () => ({
    ok: true as const,
    value: Credentials.parse({ kind: 'oauth', accessToken: 'a-2', attributes: {} }),
  }));
  const fields = [{ key: 'region', label: 'Region', type: 'text', required: false }] as const;
  const connector = mockConnector({
    auth: { apply, oauth: { ...oauth, fields, exchange }, key: { ...key, signIn }, refresh, ...changes },
    versions: { v1: mockVersion({ features: { organization: organizationFeatures() } }) },
  });
  return { connector, exchange, signIn, refresh };
}

const open = (connector: CrmConnector, method: 'oauth' | 'key', fixture: Partial<SignInFixture> = {}) =>
  openCrm({
    connector,
    method,
    signIn: { source: 'test', responses: [], ...fixture },
    fetch: () => Promise.reject(new Error('No request is expected.')),
    clock: replayClock(() => false),
  });

describe('openCrm', () => {
  test('goes through the browser with the answers and the returned values of the fixture', async () => {
    const { connector, exchange } = connectorFor(signedIn());
    const fixture = { values: { region: 'eu' }, returned: { code: 'c-1' } };
    expect(await open(connector, 'oauth', fixture)).toMatchObject({ ok: true });
    const [, input] = exchange.mock.calls[0] ?? [];
    expect(input).toMatchObject({ values: { region: 'eu' }, returned: { code: 'c-1', state: expect.any(String) } });
  });

  test('signs in with the values of the fixture when there is no browser', async () => {
    const { connector, signIn } = connectorFor(signedIn());
    expect(await open(connector, 'key', { values: { apiKey: 'k-1' } })).toMatchObject({ ok: true });
    expect(signIn).toHaveBeenCalledWith(expect.anything(), { apiKey: 'k-1' });
  });

  test('says why a sign-in failed', async () => {
    const { connector } = connectorFor(signedIn(), {
      oauth: { ...oauth, exchange: failed },
      key: { ...key, signIn: failed },
    });
    expect(await open(connector, 'oauth')).toMatchObject({
      ok: false,
      message: expect.stringMatching(/^The sign-in with oauth failed: .*internal/),
    });
    expect(await open(connector, 'key')).toMatchObject({
      ok: false,
      message: expect.stringContaining('apiKey: This answer is required.'),
    });
  });

  test('fails when the address of the sign-in page has no state, because the CRM could not give it back', async () => {
    const authorizationUrl = () => ({ ok: true as const, value: 'https://login.example.com/' });
    const { connector } = connectorFor(signedIn(), { oauth: { ...oauth, authorizationUrl } });
    expect(await open(connector, 'oauth')).toMatchObject({
      ok: false,
      message: expect.stringContaining('has no query parameter state'),
    });
  });

  test('says why a connector refuses the answers of the fixture', async () => {
    const authorizationUrl = () => fail('validation_failed', 'The region is not known.');
    const { connector } = connectorFor(signedIn(), { oauth: { ...oauth, authorizationUrl } });
    expect(await open(connector, 'oauth')).toMatchObject({
      ok: false,
      message: expect.stringContaining('The region is not known.'),
    });
  });

  test('gives what is wrong with a connector that cannot be used', async () => {
    const { connector } = connectorFor(signedIn());
    expect(await open({ ...connector, defaultVersion: 'v9' }, 'oauth')).toMatchObject({
      ok: false,
      message: expect.stringContaining('is not a valid CrmConnector'),
    });
  });

  test('keeps the refreshed credentials of the connection', async () => {
    const { connector, refresh } = connectorFor(signedIn('2025-01-01T00:00:00Z'));
    const opened = await open(connector, 'oauth');
    if (!opened.ok) throw new Error(opened.message);
    await opened.crm.fields.list('organization');
    await opened.crm.fields.list('organization');
    await opened.close();
    expect(refresh).toHaveBeenCalledOnce();
  });
});
