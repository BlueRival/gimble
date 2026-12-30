import { describe, expect, it } from 'vitest';
import { json } from '@gimble/core/testkit';
import { fail } from '../../../src/contract/outcome.js';
import type { CredentialStore } from '../../../src/contract/storage.js';
import { coreWorld, dayMs, signInConnector, storageWith } from '../../support/core-world.js';
import { mockConnector } from '../../support/mock-connector.js';

const weekMs = 7 * dayMs;

describe('the upkeep', () => {
  it('renews a connection that nobody used for a week, and not before', async () => {
    const { own, signIn, clock, round, asked } = await coreWorld();
    const id = await signIn();
    clock.advance(weekMs - 1);
    await round();
    expect(asked.refreshed).toEqual([]);
    clock.advance(1);
    await round();
    expect(asked.refreshed).toMatchObject([{ refreshToken: 'refresh-1' }]);
    await round();
    expect(asked.refreshed).toHaveLength(1);
    expect(await own.auth.status(id)).toBe('ready');
    clock.advance(weekMs);
    await round();
    expect(asked.refreshed).toMatchObject([{}, { refreshToken: 'refresh-2' }]);
  });

  it('never renews a key that a connector made from a sign-in in the browser', async () => {
    const { connector, asked } = signInConnector();
    const { oauth } = connector.auth;
    if (oauth === undefined) throw new Error('oauth');
    const exchange: typeof oauth.exchange = async (ctx, input) => {
      const got = await oauth.exchange(ctx, input);
      const credentials = { kind: 'api_key', apiKey: 'long-lived-1', attributes: {} } as const;
      return got.ok ? { ok: true, value: { ...got.value, credentials } } : got;
    };
    const keyed = { ...connector, auth: { ...connector.auth, oauth: { ...oauth, exchange } } };
    const { own, signIn, clock, round } = await coreWorld({ connectors: [keyed] });
    const id = await signIn();
    clock.advance(60 * weekMs);
    await round();
    expect(asked.refreshed).toEqual([]);
    expect(await own.auth.status(id)).toBe('ready');
    expect(await (await own.connect(id)).deals.get('d-1')).toMatchObject({ ok: true });
    expect(asked.exchanged).toHaveLength(1);
  });

  it('leaves a connection to one of many processes', async () => {
    const { connector, asked } = signInConnector();
    const first = await coreWorld({ connectors: [connector] });
    const others = await Promise.all(
      [1, 2, 3].map(async () => coreWorld({ connectors: [connector], shared: first.storage })),
    );
    for (let made = 0; made < 12; made += 1) await first.signIn();
    const all = [first, ...others];
    for (const { clock } of all) clock.advance(weekMs);
    await Promise.all(all.map(async ({ round }) => round()));
    expect(asked.refreshed).toHaveLength(12);
    expect(new Set(asked.refreshed.map((credentials) => JSON.stringify(credentials))).size).toBe(12);
  });

  it('marks a connection that the CRM no longer renews, and asks for it no more', async () => {
    let refreshes = 0;
    const refresh = async () => {
      refreshes += 1;
      return Promise.resolve(fail('auth_required', 'The user took the access away.'));
    };
    const { own, signIn, clock, round, storage } = await coreWorld({
      connectors: [signInConnector({}, { refresh }).connector],
    });
    const id = await signIn();
    for (let turn = 0; turn < 2; turn += 1) {
      clock.advance(weekMs);
      await round();
    }
    expect(refreshes).toBe(1);
    expect(await own.auth.status(id)).toBe('failed');
    expect(storage.rows.get(id)?.record.dueAt).toBeNull();
  });

  it('tries again a day later when the CRM is down, and tells the operator', async () => {
    let refreshes = 0;
    const refresh = async () => {
      refreshes += 1;
      return Promise.resolve(fail('unavailable', 'The CRM is down.', { retryable: true }));
    };
    const { own, signIn, clock, round, log } = await coreWorld({
      connectors: [signInConnector({}, { refresh }).connector],
    });
    const id = await signIn();
    clock.advance(weekMs);
    await round();
    await round();
    expect(refreshes).toBe(1);
    expect(log.failures()).toMatchObject([{ operation: 'upkeep', connectionId: id, errorCode: 'unavailable' }]);
    expect(await own.auth.status(id)).toBe('ready');
    clock.advance(dayMs);
    await round();
    expect(refreshes).toBe(2);
  });

  it('keeps the connections of a connector that is not there now', async () => {
    const first = await coreWorld();
    const id = await first.signIn();
    const other = mockConnector({ name: 'other-crm' });
    const { clock, round, storage } = await coreWorld({ connectors: [other], shared: first.storage });
    clock.advance(weekMs);
    await round();
    expect(storage.rows.has(id)).toBe(true);
  });

  it('goes on with the others when one cannot be opened', async () => {
    const first = await coreWorld({ encryptionKey: Buffer.alloc(32, 2).toString('base64') });
    const unreadable = await first.signIn();
    const { signIn, clock, round, asked, log } = await coreWorld({ shared: first.storage });
    await signIn();
    clock.advance(weekMs);
    await round();
    expect(asked.refreshed).toHaveLength(1);
    expect(log.of('upkeep_failed')).toMatchObject([{ connectionId: unreadable }]);
    await round();
    expect(log.of('upkeep_failed')).toHaveLength(1);
  });

  it('goes on after a round in which the database failed, and tells the operator', async () => {
    const first = await coreWorld();
    let rounds = 0;
    const claimDue: CredentialStore['claimDue'] = async (query) => {
      rounds += 1;
      if (rounds === 1) throw new Error('The database is gone.');
      return first.storage.storage.credentials().claimDue(query);
    };
    const storage = storageWith(first.storage, { claimDue });
    await first.signIn();
    const { clock, round, asked, log } = await coreWorld({ storage });
    clock.advance(weekMs);
    await round();
    expect(log.of('upkeep_failed')).toEqual([{ reason: 'The database is gone.' }]);
    await round();
    expect(asked.refreshed).toHaveLength(1);
  });

  it('does not ask the CRM for a connection that ended while another process put it off', async () => {
    const { own, signIn, clock, round, asked, storage, web } = await coreWorld({ answer: () => json(401, {}) });
    const id = await signIn();
    const store = storage.storage.credentials();
    const { connector } = signInConnector({}, { refresh: async () => fail('auth_required', 'It ended.') });
    const other = await coreWorld({ connectors: [connector], shared: storage });
    other.clock.advance(weekMs);
    await other.round();
    expect(await own.auth.status(id)).toBe('failed');
    const { version = 0 } = (await store.get(id)) ?? {};
    await store.update(id, version, { dueAt: new Date(clock.now()).toISOString() });
    await round();
    expect([asked.refreshed, web.sent]).toEqual([[], []]);
    expect((await store.get(id))?.dueAt).toBeNull();
  });

  it('ends with the core', async () => {
    const { core, signIn, clock, asked } = await coreWorld();
    await signIn();
    clock.advance(weekMs);
    await core.stop();
    expect(asked.refreshed).toEqual([]);
  });
});
