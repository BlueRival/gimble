import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ConnectorAuth } from '../../../src/contract/connector.js';
import type { HttpRequest } from '../../../src/contract/http.js';
import type { Outcome } from '../../../src/contract/outcome.js';
import { Credentials } from '../../../src/model/connection.js';
import { createEnvironment } from '../../../src/runtime/environment.js';
import { createLimiter } from '../../../src/runtime/limiter.js';
import { openSession } from '../../../src/runtime/session.js';
import { oauthConnection } from '../../samples/connections.js';
import { mockConnector, mockVersion } from '../../support/mock-connector.js';
import { fakeClock, json, mockFetch } from '@gimble/core/testkit';
import { mockStore } from '../../support/mock-store.js';

const request = (changes: Partial<HttpRequest> = {}): HttpRequest => ({
  method: 'GET',
  url: 'https://api.example.com/deals',
  operation: 'deal.list',
  retrySafe: true,
  auth: 'grant',
  ...changes,
});
const Any = z.object({});

interface Parts {
  readonly auth?: Partial<ConnectorAuth>;
  readonly answer?: Parameters<typeof mockFetch>[0];
}

function setUp({ auth, answer = () => json(200, {}) }: Parts = {}) {
  const clock = fakeClock();
  const web = mockFetch(answer);
  const data = oauthConnection();
  const store = mockStore(data);
  const plain = mockConnector();
  const version = mockVersion();
  const connector = { ...plain, versions: { v1: mockVersion(), v2: version }, auth: { ...plain.auth, ...auth } };
  const stopping = new AbortController();
  const session = openSession({
    env: createEnvironment({ clock, fetch: web.fetch }),
    connector,
    connectionId: 'c-7',
    versionName: 'v2',
    version,
    data,
    update: store.update,
    limiter: createLimiter({ clock }),
    ttlMs: 600_000,
    signal: stopping.signal,
    refused: async () => new Error('Sign in again.'),
  });
  const stop = () => {
    stopping.abort();
  };
  return { clock, web, store, session, stop };
}

const renewed = Credentials.parse({
  kind: 'oauth',
  accessToken: 'access-1',
  accessTokenExpiresAt: '2026-01-01T03:00:00Z',
  refreshToken: 'refresh-1',
  attributes: {},
});

describe('a session', () => {
  it('gives handlers the tenant, valid credentials and requests that carry them', async () => {
    const { session, web } = setUp();
    const ctx = await session.context('v2');
    if (!ctx.ok) throw new Error('no context');
    expect(ctx.value).toMatchObject({ tenant: { tenantId: 't-1' }, credentials: { accessToken: 'access-0' } });
    await ctx.value.http.json(request(), Any, () => ({ kind: 'ok' }));
    expect(web.sent[0]?.headers.get('authorization')).toBe('access-0');
  });

  it('refreshes with the functions of the connector, without the grant on the request', async () => {
    const refresh = vi.fn<NonNullable<ConnectorAuth['refresh']>>(async (ctx) => {
      const sent = await ctx.http.json(request({ operation: 'auth.refresh', auth: 'none' }), Any, () => ({
        kind: 'ok',
      }));
      return sent.ok ? { ok: true, value: renewed } : sent;
    });
    const { clock, session, web, store } = setUp({ auth: { refresh } });
    clock.advance(3_600_000);
    const ctx = await session.context('v2');
    expect(ctx).toMatchObject({ ok: true, value: { credentials: { accessToken: 'access-1' } } });
    expect(web.sent).toHaveLength(1);
    expect(web.sent[0]?.headers.has('authorization')).toBe(false);
    expect(store.stored().connection.revision).toBe(1);
  });

  it('gives a refresh no grant, because the grant is what it replaces', async () => {
    const refresh = vi.fn<NonNullable<ConnectorAuth['refresh']>>(async (ctx) => {
      const sent = await ctx.http.json(request({ operation: 'auth.refresh' }), Any, () => ({ kind: 'ok' }));
      return sent.ok ? { ok: true, value: renewed } : sent;
    });
    const { clock, session, web } = setUp({ auth: { refresh } });
    clock.advance(3_600_000);
    expect(await session.context('v2')).toMatchObject({ error: { code: 'internal' } });
    expect(web.sent).toHaveLength(0);
  });

  it('starts no refresh once the core stopped', async () => {
    const refresh = vi.fn(async (): Promise<Outcome<Credentials>> => ({ ok: true, value: renewed }));
    const { clock, session, stop } = setUp({ auth: { refresh } });
    clock.advance(3_600_000);
    stop();
    expect(await session.context('v2')).toMatchObject({ error: { code: 'aborted' } });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('finds only the versions the connector has', () => {
    const { session } = setUp();
    expect(session.version('v1')).toBeDefined();
    expect(session.version('v9')).toBeUndefined();
    expect(session.version('toString')).toBeUndefined();
  });

  it('ends what is in flight when the core stops, and opens nothing after', async () => {
    let arrived: () => void = () => undefined;
    const sending = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    const { session, web, stop } = setUp({
      answer: () => {
        arrived();
        return 'never';
      },
    });
    const ctx = await session.context('v2');
    if (!ctx.ok) throw new Error('no context');
    const call = ctx.value.http.json(request(), Any, () => ({ kind: 'ok' }));
    await sending;
    stop();
    expect(await call).toMatchObject({ error: { code: 'aborted' } });
    expect(await session.context('v2')).toMatchObject({ error: { code: 'aborted' } });
    expect(web.sent).toHaveLength(1);
  });

  it('lets a refresh that was sent go on when the core stops, so that its token is stored', async () => {
    const started = Promise.withResolvers<undefined>();
    const answer = Promise.withResolvers<Outcome<Credentials>>();
    const refresh = () => {
      started.resolve(undefined);
      return answer.promise;
    };
    const { clock, session, store, stop } = setUp({ auth: { refresh } });
    clock.advance(3_600_000);
    const call = session.context('v2');
    await started.promise;
    stop();
    answer.resolve({ ok: true, value: renewed });
    expect(await call).toMatchObject({ error: { code: 'aborted' } });
    expect(store.stored().connection.revision).toBe(1);
  });
});
