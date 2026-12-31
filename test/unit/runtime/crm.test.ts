import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ObjectHandlers } from '../../../src/contract/connector.js';
import { fail } from '../../../src/contract/outcome.js';
import { createLimiter } from '../../../src/runtime/limiter.js';
import { deal } from '../../samples/deals.js';
import { features } from '../../samples/features.js';
import { definition } from '../../samples/fields.js';
import { fakeClock } from '@gimble/core/testkit';
import { mockVersion } from '../../support/mock-connector.js';
import { openCrm } from '../../support/open-crm.js';

const request = {
  operation: 'deal.get',
  method: 'GET',
  url: 'https://api.example.com/deals',
  retrySafe: true,
  auth: 'grant',
} as const;

/** Deals that are read over HTTP. */
const online = {
  deal: {
    get: async (ctx) => {
      const answer = await ctx.http.json(request, z.object({}), () => ({ kind: 'ok' }));
      return answer.ok ? { ok: true, value: deal() } : answer;
    },
  },
} satisfies ObjectHandlers;

describe('a Crm', () => {
  it('sends nothing and stores nothing when it is opened', () => {
    const { web, store } = openCrm({ objects: online });
    expect(web.sent).toEqual([]);
    expect(store.updates()).toBe(0);
  });

  it('lists the fields of one object, and keeps them', async () => {
    const list = vi.fn(async () => ({ ok: true as const, value: { items: [definition()] } }));
    const fields = { list, settings: async () => ({ ok: true as const, value: {} }) };
    const { crm } = openCrm({ objects: online, version: { fields } });
    expect(await crm.fields.list('deal')).toEqual({ ok: true, value: [definition()] });
    const missing = await crm.fields.list('contact');
    expect(missing).toMatchObject({ error: { code: 'unsupported', operation: 'fields.list' } });
    await crm.fields.list('deal');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('reads field definitions page by page, and stops at pages that repeat', async () => {
    let last: string | undefined = 'p2';
    const list = vi.fn(async (_ctx: object, _type: string, cursor?: string) => {
      const items = [definition({ key: cursor ?? 'first' })];
      return {
        ok: true as const,
        value: { items, ...((cursor === undefined ? 'p2' : last) === undefined ? {} : { nextCursor: 'p2' }) },
      };
    });
    const fields = { list, settings: async () => ({ ok: true as const, value: {} }) };
    const { crm } = openCrm({ objects: online, version: { fields } });
    expect(await crm.fields.list('deal')).toMatchObject({ error: { code: 'internal', operation: 'fields.list' } });
    expect(list.mock.calls.map(([, , cursor]) => cursor)).toEqual([undefined, 'p2']);
    last = undefined;
    const both = [definition({ key: 'first' }), definition({ key: 'p2' })];
    expect(await crm.fields.list('deal')).toEqual({ ok: true, value: both });
  });

  it('tells what works, and only for the objects the tenant has', async () => {
    const version = { narrow: async () => ({ ok: true as const, value: { deal: features() } }) };
    const { crm } = openCrm({ objects: { ...online, contact: {} }, version });
    const found = await crm.capabilities();
    expect(found.ok && Object.keys(found.value.objects)).toEqual(['deal']);
    expect(found).toMatchObject({ value: { objects: { deal: { operations: ['get'] } } } });
  });

  it('sends the calls of each object to the handler of that object', async () => {
    const types = [
      ['user', 'users'],
      ['organization', 'organizations'],
      ['contact', 'contacts'],
      ['lead', 'leads'],
      ['deal', 'deals'],
      ['pipeline', 'pipelines'],
      ['task', 'tasks'],
      ['call', 'calls'],
      ['meeting', 'meetings'],
      ['note', 'notes'],
      ['email', 'emails'],
    ] as const;
    const called: string[] = [];
    const get = (objectType: string) => async () => {
      called.push(objectType);
      return fail('not_found', 'There is no such record.');
    };
    const objects = Object.fromEntries(types.map(([objectType]) => [objectType, { get: get(objectType) }]));
    const { crm } = openCrm({ objects });
    for (const [objectType, name] of types) {
      const answer = await crm[name].get('x-1');
      expect(answer).toMatchObject({ error: { code: 'not_found', operation: `${objectType}.get` } });
    }
    expect(called).toEqual(types.map(([objectType]) => objectType));
  });

  it('gives the failure when the fields cannot be looked up', async () => {
    const fields = {
      list: async () => fail('unavailable', 'Try again later.', { retryable: true }),
      settings: async () => ({ ok: true as const, value: {} }),
    };
    const { crm } = openCrm({ objects: online, version: { fields } });
    expect(await crm.capabilities()).toMatchObject({ error: { code: 'unavailable', operation: 'capabilities' } });
  });

  it('does nothing once the core stopped', async () => {
    const { crm, web, stop } = openCrm({ objects: online });
    stop();
    const answers = [await crm.deals.get('d-1'), await crm.fields.list('deal'), await crm.capabilities()];
    for (const answer of answers) expect(answer).toMatchObject({ error: { code: 'aborted' } });
    expect(web.sent).toEqual([]);
  });

  it('throws from every method when the CRM no longer accepts the credentials', async () => {
    const refusedByCrm = async () => fail('auth_required', 'Sign in again.', { reference: 'reference-1' });
    const list = async () => refusedByCrm();
    const fields = { list: refusedByCrm, settings: async () => ({ ok: true as const, value: {} }) };
    const { crm, refused } = openCrm({ objects: { deal: { list } }, version: { fields } });
    const first = crm.deals.all()[Symbol.asyncIterator]();
    const calls = [crm.deals.list(), first.next(), crm.fields.list('deal'), crm.capabilities()];
    for (const call of calls) await expect(call).rejects.toThrow('Sign in again.');
    expect(refused).toEqual(Array.from({ length: 4 }, () => 'reference-1'));
  });

  it('runs two versions side by side, each with its own adapter', async () => {
    const named = (name: string) =>
      mockVersion({
        features: { deal: features() },
        objects: { deal: { get: async () => ({ ok: true, value: deal({ name }) }) } },
      });
    const versions = { v1: named('from v1'), v2: named('from v2') };
    const old = openCrm({ versions, versionName: 'v1' });
    const current = openCrm({ versions });
    expect(await old.crm.deals.get('d-1')).toMatchObject({ value: { name: 'from v1' } });
    expect(await current.crm.deals.get('d-1')).toMatchObject({ value: { name: 'from v2' } });
  });

  it('counts requests together with the handles that share its limiter, and with no other', async () => {
    const clock = fakeClock();
    const limiter = createLimiter({ clock });
    const limits = [{ kind: 'rate' as const, scope: 'tenant' as const, limit: 1, windowMs: 5_000 }];
    const parts = { objects: online, limits, clock };
    const first = openCrm({ ...parts, limiter });
    const second = openCrm({ ...parts, limiter });
    const apart = openCrm(parts);
    expect(await first.crm.deals.get('d-1')).toMatchObject({ ok: true });
    expect(await apart.crm.deals.get('d-1')).toMatchObject({ ok: true });
    const waiting = second.crm.deals.get('d-1');
    await clock.whenSleeping(5_000);
    expect(second.web.sent).toEqual([]);
    clock.advance(5_000);
    expect(await waiting).toMatchObject({ ok: true });
  });
});
