import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCore, type Crm, CredentialsError, UsageError } from '../../src/index.js';
import { memoryStorage } from '../../src/testkit/memory-storage.js';
import { httpApplication } from '../support/http-application.js';
import { httpConnector } from '../testkit/http-connector.js';
import { json, mockFetch } from '@gimble/core/testkit';

const organization = { id: 'c-1', name: 'Example Ltd' };
const pages = { successUrl: 'https://app.example.com/crm?tab=1', failureUrl: 'https://app.example.com/sorry' };
const publicUrl = 'https://app.example.com/api/crm';

/** The CRM: it gives a token for the code c-1, and knows one organization. */
const crmAnswers = (url: URL) => {
  if (url.pathname === '/token') return json(200, { access_token: 'a-1', tenant: 't-1' });
  if (url.pathname === '/fields/organization') return json(200, []);
  return url.pathname === '/organizations/c-1' ? json(200, organization) : json(404, {});
};

/** An application with a web server, a storage and one CRM, as somebody who uses Gimble builds it. */
async function application() {
  const { transport, listen, close } = await httpApplication()({
    publicUrl,
    subpath: '/inner',
    userId: async (header) => Promise.resolve(header),
  });
  const core = createCore({
    encryptionKey: Buffer.alloc(32, 3).toString('base64'),
    storage: memoryStorage().storage,
    transport,
    connectors: [httpConnector()],
  });
  await core.start();
  const address = await listen();
  /** Opens an address of the application in a browser where `user` is signed in, and gives where it is sent. */
  const open = async (url: string, user: string) => {
    const { pathname, search } = new URL(url);
    const inner = `${address}/inner${pathname.slice('/api/crm'.length)}${search}`;
    const { status, headers } = await browse(inner, { redirect: 'manual', headers: { 'x-user': user } });
    return { status, location: headers.get('location') ?? '' };
  };
  /** Signs user-1 in to the CRM, and gives the id of the connection and where the browser ends. */
  const signIn = async () => {
    const { id, url } = await core.connector('acme-crm').auth.oauth.create({ userId: 'user-1', ...pages });
    const toCrm = await open(url, 'user-1');
    const state = new URL(toCrm.location).searchParams.get('state') ?? '';
    const back = new URLSearchParams({ state, code: 'c-1' });
    return { id, done: await open(`${publicUrl}/acme-crm/return?${back.toString()}`, 'user-1') };
  };
  const stop = async () => {
    await core.stop();
    await close();
  };
  return { core, open, signIn, stop };
}

const browse = globalThis.fetch;

describe('an application', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch((sent) => crmAnswers(sent.url)).fetch);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('signs a user in to a CRM in the browser, and uses the connection', async () => {
    const { core, signIn, stop } = await application();
    const [listed] = core.connectors();
    expect(listed).toMatchObject({ name: 'acme-crm', auth: [{ method: 'oauth', flow: true }] });
    const acme = core.connector(listed?.name ?? '');
    const { id, done } = await signIn();
    expect(done).toEqual({ status: 302, location: `${pages.successUrl}&connectionId=${id}` });

    const crm: Crm = await acme.connect(id);
    expect(await crm.organizations.get('c-1')).toMatchObject({ ok: true, value: organization });
    expect(await crm.organizations.get('c-2')).toMatchObject({ ok: false, error: { code: 'not_found' } });
    await acme.auth.delete(id);
    await expect(acme.connect(id)).rejects.toThrow(UsageError);
    await stop();
  });

  it('sends a browser of another user to the failure page', async () => {
    const { core, open, stop } = await application();
    const { id, url } = await core.connector('acme-crm').auth.oauth.create({ userId: 'user-1', ...pages });
    const sent = new URL((await open(url, 'user-2')).location);
    expect(sent.origin + sent.pathname).toBe(pages.failureUrl);
    expect(Object.fromEntries(sent.searchParams)).toEqual({ error: 'user_mismatch', connectionId: id });
    await stop();
  });

  it('learns from an exception that the CRM no longer accepts the credentials', async () => {
    const { core, signIn, stop } = await application();
    const acme = core.connector('acme-crm');
    const { id } = await signIn();
    const crm = await acme.connect(id);
    vi.stubGlobal('fetch', mockFetch(() => json(401, {})).fetch);
    await expect(crm.organizations.get('c-1')).rejects.toThrow(CredentialsError);
    expect(await acme.auth.status(id)).toBe('failed');
    await expect(acme.connect(id)).rejects.toThrow(CredentialsError);
    await stop();
  });
});
