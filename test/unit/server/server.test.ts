import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ConnectorAuth, ConnectorSetup, ObjectHandlers } from '../../../src/contract/connector.js';
import { fail } from '../../../src/contract/outcome.js';
import { UsageError } from '../../../src/contract/usage-error.js';
import { TenantId } from '../../../src/model/primitives.js';
import { json, mockFetch } from '../../../src/testkit/mock-fetch.js';
import { hourMs, other, pat, eve, publicUrl, use, worked, world } from '../../support/server-world.js';
import { mockConnector } from '../../support/mock-connector.js';

describe('a sign-in', () => {
  it('gives the page a redirect, and stores nothing that can be read', async () => {
    const { shown, back, rows } = world();
    const first = await shown('POST', '/setups', { body: { target: 'crm' } });
    expect(first).toMatchObject({ kind: 'redirect' });
    expect(first).not.toHaveProperty('setup');
    expect(await shown('GET', `/setups/${first.setupId}`)).toEqual(first);
    const to = await back(first.setupId, 'c-1');
    expect([to.get('tab'), to.has('connection'), to.has('error')]).toEqual(['crm', true, false]);
    expect(JSON.stringify([...rows.values()])).not.toMatch(/access-|refresh-|Account/);
  });

  it('sends its code to the CRM once when the browser comes back to two servers at once', async () => {
    const { a, b, back, shown, count, rows } = world();
    const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    await Promise.all([back(setupId, 'c-1', { on: a }), back(setupId, 'c-1', { on: b })]);
    expect(count.codes).toBe(1);
    expect([...rows.values()].map(({ collection }) => collection)).toEqual(['connection']);
  });

  it('belongs to the person who started it, and ends after half an hour', async () => {
    const { back, shown, clock, count } = world();
    const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    for (const caller of [eve, other]) {
      expect((await back(setupId, 'c-1', caller ? { caller } : {})).get('error')).toBe('not_found');
      expect((await shown('GET', `/setups/${setupId}`, caller ? { caller } : {})).code).toBe('not_found');
    }
    clock.advance(hourMs / 2);
    expect((await back(setupId, 'c-1')).get('error')).toBe('not_found');
    expect(count.codes).toBe(0);
  });

  it('sends no code when the setup ends while the application looks up the target', async () => {
    const { back, clock, count, server, shown } = world();
    const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    const target = async () => {
      clock.advance(hourMs);
      return Promise.resolve({ connector: mockConnector(), options: {} });
    };
    expect((await back(setupId, 'c-1', { on: server({ target }) })).get('error')).toBe('not_found');
    expect(count.codes).toBe(0);
  });

  it('lets the person choose one of several accounts after the browser came back', async () => {
    const { a, back, shown } = world({ accounts: ['t-1', 't-2'] });
    const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    expect((await back(setupId, 'c-1')).get('setup')).toBe(setupId);
    expect((await shown('GET', `/setups/${setupId}`)).kind).toBe('form');
    const wrong = await shown('POST', `/setups/${setupId}`, { body: { account: 't-3' } });
    expect(wrong.code).toBe('validation_failed');
    const { kind, connectionId } = await shown('POST', `/setups/${setupId}`, { body: { account: 't-2' } });
    expect(kind).toBe('ready');
    const connections = await a.connections({ group: 'acme' });
    expect(connections).toEqual([
      { group: 'acme', connectionId, target: 'crm', account: 'Account t-2', signInNeeded: false },
    ]);
  });
});

describe('a sign-in with an API key', () => {
  const key = { key: 'apiKey', label: 'API key', type: 'secret', required: true } as const;
  const plan: ConnectorSetup['plan'] = ({ apiKey = '' }) => ({
    ok: true,
    value: { kind: 'api_key', apiKey, attributes: {} },
  });

  it('is one form, whose wrong answer can be given again, and which leaves an account without a name out', async () => {
    const verifyApiKey: ConnectorAuth['verifyApiKey'] = async (_ctx, { apiKey, attributes }) => {
      const tenants = [{ tenantId: TenantId.parse('t-1'), attributes }];
      if (apiKey !== 'right') return Promise.resolve(fail('auth_required', 'The CRM refused this key.'));
      return Promise.resolve({ ok: true, value: { credentials: { kind: 'api_key', apiKey, attributes }, tenants } });
    };
    const { a, shown } = world({ setup: { inputs: () => [key], plan }, auth: { verifyApiKey } });
    const { kind, setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    expect(kind).toBe('form');
    expect((await shown('POST', `/setups/${setupId}`, { body: { apiKey: 'wrong' } })).code).toBe('auth_required');
    const { connectionId } = await shown('POST', `/setups/${setupId}`, { body: { apiKey: 'right' } });
    expect(await a.connections({ group: 'acme' })).toEqual([
      { group: 'acme', connectionId, target: 'crm', signInNeeded: false },
    ]);
  });

  it('is ready at once when the connector needs no answers', async () => {
    const verifyApiKey: ConnectorAuth['verifyApiKey'] = async (_ctx, { apiKey, attributes }) => {
      const tenants = [{ tenantId: TenantId.parse('t-1'), attributes }];
      return Promise.resolve({ ok: true, value: { credentials: { kind: 'api_key', apiKey, attributes }, tenants } });
    };
    const { rows, shown } = world({ setup: { plan: () => plan({ apiKey: 'fixed' }) }, auth: { verifyApiKey } });
    expect((await shown('POST', '/setups', { body: { target: 'crm' } })).kind).toBe('ready');
    expect([...rows.values()].map(({ collection }) => collection)).toEqual(['connection']);
  });

  it('reports a sign-in that the connector refuses to start', async () => {
    const refuse: ConnectorSetup['plan'] = () => fail('validation_failed', 'This address is not one of the CRM.');
    const { rows, shown } = world({ setup: { plan: refuse } });
    expect((await shown('POST', '/setups', { body: { target: 'crm' } })).code).toBe('validation_failed');
    expect(rows.size).toBe(0);
  });
});

describe('a request', () => {
  it('is refused without a person, from another site, for another customer, or to no route', async () => {
    const { a, send, shown, signIn } = world();
    const body = { target: 'crm' };
    const nobody = await a.handle(new Request(`${publicUrl}/connections`), undefined);
    const nobodyBack = await a.handle(new Request(`${publicUrl}/callback?state=x`), undefined);
    expect(nobody.status).toBe(401);
    expect(nobodyBack.headers.get('location')).toContain('error=auth_required');
    expect((await send('POST', '/setups', { body, origin: 'https://evil.example' })).status).toBe(403);
    const connectionId = await signIn('c-1');
    const others = other === undefined ? {} : { caller: other };
    expect((await send('DELETE', `/connections/${connectionId}`, others)).status).toBe(404);
    expect((await shown('POST', '/setups', { body: { connectionId }, ...others })).code).toBe('not_found');
    expect((await send('GET', '/nothing', {})).status).toBe(404);
    expect((await send('GET', '/callback', {})).headers.get('location')).toContain('error=not_found');
    expect(await (await send('GET', `/connections?after=${connectionId}`, {})).json()).toEqual({ connections: [] });
    expect((await a.handle(new Request('https://app.example.com/other/connections'), pat)).status).toBe(404);
  });

  it('is refused when its body is not what the address takes, or names no target', async () => {
    const { send, shown } = world();
    expect((await send('POST', '/setups', {})).status).toBe(422);
    expect((await shown('POST', '/setups/x', { body: [1] })).code).toBe('validation_failed');
    expect((await shown('POST', '/setups', { body: { target: 'none' } })).code).toBe('not_found');
  });

  // Stopping in the middle of a body closes the connection in Node.js, and the sender never sees the answer.
  it.each([
    { to: 'setups', what: 'a large one to its end', chunks: 20 },
    { to: 'changes?target=crm', what: 'a large one to its end', chunks: 20 },
    { to: 'changes?target=crm', what: 'an endless one to 16 MiB', chunks: Infinity },
  ])('is refused by /$to when its body is too large, after reading $what', async ({ to, chunks }) => {
    const { a } = world({ input: { onChanges: vi.fn() } });
    let sent = 0;
    const pull = (controller: ReadableStreamDefaultController<Uint8Array>) => {
      if (sent === chunks) {
        controller.close();
        return;
      }
      sent += 1;
      controller.enqueue(new Uint8Array(300_000));
    };
    const cancel = vi.fn(() => undefined);
    const body = new ReadableStream<Uint8Array>({ pull, cancel });
    const headers = { origin: new URL(publicUrl).origin };
    const request = new Request(`${publicUrl}/${to}`, { method: 'POST', headers, body, duplex: 'half' });
    expect((await a.handle(request, pat)).status).toBe(413);
    expect(sent).toBeLessThan(60);
    expect(cancel).toHaveBeenCalledTimes(chunks === Infinity ? 1 : 0);
  });

  it('is answered when the routes are at the top of a host, without a cache', async () => {
    const top = world().server({ publicUrl: 'https://app.example.com/' });
    const got = await top.handle(new Request('https://app.example.com/connections'), pat);
    expect([got.status, got.headers.get('cache-control')]).toEqual([200, 'no-store']);
    expect(await got.json()).toEqual({ connections: [] });
  });
});

describe('a stored connection', () => {
  it('is refreshed once when two servers use it with an access token that has ended', async () => {
    const { a, b, clock, count, signIn } = world();
    const id = await signIn('c-1');
    clock.advance(hourMs);
    expect(await Promise.all([use(a, id), use(b, id)])).toEqual([worked, worked]);
    expect(count).toMatchObject({ refreshes: 1, refused: 0 });
    expect(await use(a, id, 'globex')).toBe('not_found');
  });

  it('would use one refresh token twice in a storage without a lock', async () => {
    const { a, b, clock, count, signIn } = world({ locks: false });
    const id = await signIn('c-1');
    clock.advance(hourMs);
    await Promise.all([use(a, id), use(b, id)]);
    expect(count.refreshes).toBe(2);
  });

  it('keeps its id after a new sign-in', async () => {
    const { a, clock, count, signIn } = world();
    const id = await signIn('c-1');
    expect(await signIn('c-2', { connectionId: id })).toBe(id);
    clock.advance(hourMs);
    expect(await use(a, id)).toBe(worked);
    expect(count).toMatchObject({ refreshes: 1, refused: 0 });
  });

  it('works again after a new sign-in when its stored value was damaged in the meantime', async () => {
    const { a, back, rows, shown, signIn } = world();
    const connectionId = await signIn('c-1');
    const { setupId } = await shown('POST', '/setups', { body: { connectionId } });
    const key = `connection/${connectionId}`;
    const row = rows.get(key);
    if (row !== undefined) rows.set(key, { ...row, value: 'short' });
    expect((await back(setupId, 'c-2')).get('connection')).toBe(connectionId);
    expect(await use(a, connectionId)).toBe(worked);
  });

  it('opens with an old key that is still given, and neither without it nor in another row', async () => {
    const { a, keys, rows, server, signIn } = world();
    const [id, second] = [await signIn('c-1'), await signIn('c-2')];
    const rotated = server({ keys: [randomBytes(32), ...keys] });
    expect(await rotated.connections({ group: 'acme' })).toHaveLength(2);
    expect(await use(server({ keys: [randomBytes(32)] }), id)).toBe('internal');
    const [mine, theirs] = [rows.get(`connection/${id}`), rows.get(`connection/${second}`)];
    if (mine !== undefined && theirs !== undefined) rows.set(`connection/${id}`, { ...mine, value: theirs.value });
    expect(await a.connections({ group: 'acme' })).toHaveLength(1);
  });
});

describe('the clients of one connection', () => {
  const company: ObjectHandlers['company'] = {
    get: async ({ http }) => {
      const request = { operation: 'company.get', method: 'GET', url: 'https://api.example.com/1' } as const;
      const sent = { ...request, retrySafe: true, auth: 'grant' } as const;
      const answer = await http.json(sent, z.object({}), () => ({ kind: 'ok' }));
      return answer.ok ? fail('not_found', 'No such record.') : answer;
    },
  };

  it('share the limits of the CRM', async () => {
    const { fetch, sent } = mockFetch(() => json(200, {}));
    const limits = [{ kind: 'rate', scope: 'tenant', limit: 1, windowMs: 5_000 }] as const;
    const { a, clock, signIn } = world({ company, limits, input: { fetch } });
    const id = await signIn('c-1');
    expect(await use(a, id)).toBe(worked);
    const second = use(a, id);
    await clock.whenSleeping(5_000);
    expect(sent).toHaveLength(1);
    clock.advance(5_000);
    expect(await second).toBe(worked);
  });

  it('read and write, and start no watch, because the server would not know it', async () => {
    const { a, signIn } = world();
    const opened = await a.open({ group: 'acme', connectionId: await signIn('c-1') });
    const parts = opened.ok ? Object.keys(opened.value) : [];
    expect(parts).toContain('companies');
    expect(parts).not.toContain('changes');
  });

  it('ask the limiter that the application gives', async () => {
    const { fetch } = mockFetch(() => json(200, {}));
    const acquire = vi.fn(async () => Promise.resolve(() => undefined));
    const { a, signIn } = world({ company, input: { fetch, limiter: { acquire } } });
    const id = await signIn('c-1');
    expect(await use(a, id)).toBe(worked);
    expect(acquire).toHaveBeenCalledTimes(1);
  });
});

describe('a stored value that was damaged', () => {
  it('is an error of the application, is named in the log, and is deleted by force', async () => {
    const warn = vi.fn();
    const logger = { debug: vi.fn(), info: vi.fn(), warn, error: vi.fn() };
    const { a, clock, rows, send, signIn } = world({ input: { logger } });
    const id = await signIn('c-1');
    const row = rows.get(`connection/${id}`);
    const opened = await a.open({ group: 'acme', connectionId: id });
    if (row !== undefined) rows.set(`connection/${id}`, { ...row, value: 'short' });
    clock.advance(hourMs);
    const got = opened.ok ? await opened.value.companies.get('1') : opened;
    expect(got).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    expect((await send('DELETE', `/connections/${id}`, {})).status).toBe(500);
    expect(await a.connections({ group: 'acme' })).toEqual([]);
    expect(warn).toHaveBeenCalledWith('stored_connection_unreadable', { connectionId: id });
    expect((await send('DELETE', `/connections/${id}?force=true`, {})).status).toBe(200);
    expect(rows.size).toBe(0);
  });
});

describe('disconnect', () => {
  it('ends the sign-in at the CRM and deletes the connection', async () => {
    const { a, count, send, signIn } = world();
    const id = await signIn('c-1');
    expect((await send('DELETE', `/connections/${id}`, {})).status).toBe(200);
    expect([count.revoked, await a.connections({ group: 'acme' })]).toEqual([1, []]);
  });

  it('keeps the connection and says why when the CRM cannot be reached, unless it is forced', async () => {
    const { a, end, send, signIn } = world();
    const id = await signIn('c-1');
    end();
    expect((await send('DELETE', `/connections/${id}`, {})).status).toBe(502);
    expect(await a.connections({ group: 'acme' })).toHaveLength(1);
    expect((await send('DELETE', `/connections/${id}?force=true`, {})).status).toBe(200);
    expect(await a.connections({ group: 'acme' })).toEqual([]);
  });
});

describe('the connections of all groups', () => {
  it('are for the operator, a page at a time, and the page of a customer never shows a group', async () => {
    const { a, send, back, shown } = world();
    for (const [index, caller] of [
      { user: 'pat', group: 'acme' },
      { user: 'pat', group: 'globex' },
    ].entries()) {
      const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' }, caller });
      await back(setupId, `c-${String(index)}`, { caller });
    }
    const all = await a.allConnections();
    expect(all.map(({ group }) => group).toSorted()).toEqual(['acme', 'globex']);
    expect(await a.allConnections({ after: all[0]?.connectionId ?? '' })).toEqual([all[1]]);
    expect(await a.connections({ group: 'globex' })).toHaveLength(1);
    expect(await (await send('GET', '/connections', {})).text()).not.toContain('group');
  });
});

describe('a target that this customer may no longer use', () => {
  it('stops its setups and connections, which can still be deleted by force', async () => {
    const { a, server, shown, signIn } = world();
    const connection = { group: 'acme', connectionId: await signIn('c-1') };
    const { setupId } = await shown('POST', '/setups', { body: { target: 'crm' } });
    const without = server({ target: async () => Promise.resolve(undefined) });
    const back = await without.handle(new Request(`${publicUrl}/callback?state=${setupId}&code=c-2`), pat);
    expect(back.headers.get('location')).toContain('error=not_found');
    expect((await without.open(connection)).ok).toBe(false);
    expect((await without.disconnect(connection)).ok).toBe(false);
    expect(await a.connections({ group: 'acme' })).toHaveLength(1);
    expect((await without.disconnect({ ...connection, force: true })).ok).toBe(true);
    expect(await a.connections({ group: 'acme', after: '' })).toEqual([]);
  });
});

describe('a connection that is deleted while it is in use', () => {
  it('ends the call as unavailable, and a new sign-in for it as not found', async () => {
    const { a, back, clock, shown, signIn } = world();
    const connectionId = await signIn('c-1');
    const { setupId } = await shown('POST', '/setups', { body: { connectionId } });
    const opened = await a.open({ group: 'acme', connectionId });
    await a.disconnect({ group: 'acme', connectionId });
    clock.advance(hourMs / 3);
    expect((await back(setupId, 'c-2')).get('error')).toBe('not_found');
    clock.advance(hourMs);
    const got = opened.ok ? await opened.value.companies.get('1') : opened;
    expect(got).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    expect(await a.connections({ group: 'acme' })).toEqual([]);
  });
});

describe('createServer', () => {
  it('refuses keys and addresses that cannot work', () => {
    const { server } = world();
    expect(() => server({ keys: [] })).toThrow(UsageError);
    expect(() => server({ keys: [randomBytes(16)] })).toThrow(/32/);
    expect(() => server({ returnTo: '/settings' })).toThrow(UsageError);
  });

  it('refuses a group id that a database could not hold or look up', async () => {
    const { a, send } = world();
    const target = { target: 'crm', options: {} };
    for (const group of ['', 'g'.repeat(256)]) {
      await expect(send('GET', '/connections', { caller: { user: 'pat', group } })).rejects.toThrow(UsageError);
      await expect(a.options.set({ group, ...target })).rejects.toThrow('1 to 255 characters');
    }
    expect((await send('GET', '/connections', { caller: { user: 'pat', group: 'g'.repeat(255) } })).status).toBe(200);
  });
});
