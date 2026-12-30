import { describe, expect, it } from 'vitest';
import type { DirectSignIn, ObjectHandlers } from '../../../src/contract/connector.js';
import { fail } from '../../../src/contract/outcome.js';
import { CredentialsError, UsageError } from '../../../src/index.js';
import { deal } from '../../samples/deals.js';
import { features } from '../../samples/features.js';
import { coreWorld, encryptionKey, signInConnector, storageWith } from '../../support/core-world.js';
import { mockVersion } from '../../support/mock-connector.js';

type DealGet = NonNullable<NonNullable<ObjectHandlers['deal']>['get']>;

const refusing = () => {
  const get = async () => fail('auth_required', 'The CRM says no.');
  return signInConnector({
    versions: { v2: mockVersion({ features: { deal: features() }, objects: { deal: { get } } }) },
  });
};

describe('connect', () => {
  it('sends nothing', async () => {
    const { own, signIn, web, asked } = await coreWorld();
    await own.connect(await signIn());
    expect(web.sent).toEqual([]);
    expect(asked.refreshed).toEqual([]);
  });

  it('throws for an id that is not there, and for one of another connector', async () => {
    const other = signInConnector({ name: 'other-crm' }).connector;
    const { core, own, signIn } = await coreWorld({ connectors: [signInConnector().connector, other] });
    const id = await signIn();
    await expect(core.connector('other-crm').connect(id)).rejects.toThrow(UsageError);
    await expect(core.connector('other-crm').auth.status(id)).rejects.toThrow(UsageError);
    await expect(core.connector('other-crm').auth.delete(id)).rejects.toThrow(UsageError);
    await expect(own.connect('nonsense')).rejects.toThrow('acme-crm has no connection with the id "nonsense".');
  });

  it('opens a connection with the version it signed in with, and with the default when that is gone', async () => {
    const named = (name: string) =>
      mockVersion({
        features: { deal: features() },
        objects: { deal: { get: async () => ({ ok: true, value: deal({ name }) }) } },
      });
    const start = async (versions: Readonly<Record<string, string>>, defaultVersion: string, shared?: object) => {
      const made = Object.fromEntries(Object.entries(versions).map(([key, name]) => [key, named(name)]));
      const { connector } = signInConnector({ versions: made, defaultVersion });
      return coreWorld({ connectors: [connector], ...shared });
    };
    const first = await start({ v1: 'one' }, 'v1');
    const id = await first.signIn();
    const shared = { shared: first.storage };
    const later = await start({ v1: 'one', v2: 'two' }, 'v2', shared);
    expect(await (await later.own.connect(id)).deals.get('d-1')).toMatchObject({ value: { name: 'one' } });
    const last = await start({ v2: 'two' }, 'v2', shared);
    expect(await (await last.own.connect(id)).deals.get('d-1')).toMatchObject({ value: { name: 'two' } });
  });

  it('says to check the key when the storage was filled with another one', async () => {
    const first = await coreWorld();
    const id = await first.signIn();
    const second = await coreWorld({
      encryptionKey: Buffer.alloc(32, 2).toString('base64'),
      shared: first.storage,
    });
    await expect(second.own.connect(id)).rejects.toThrow('cannot be opened. Check encryptionKey.');
    expect(encryptionKey).not.toBe('');
  });
});

describe('credentials that the CRM no longer accepts', () => {
  it('make the call throw, and every connect after it, until somebody signs in again', async () => {
    const { own, signIn, log } = await coreWorld({ connectors: [refusing().connector] });
    const id = await signIn();
    const crm = await own.connect(id);
    const error = await crm.deals.get('d-1').catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(CredentialsError);
    expect(error).toMatchObject({ connectionId: id, reference: log.failures()[0]?.['reference'] });
    expect(await own.auth.status(id)).toBe('failed');
    await expect(own.connect(id)).rejects.toThrow(CredentialsError);
    await signIn(id);
    expect(await own.auth.status(id)).toBe('ready');
    await own.connect(id);
  });

  it('do not end a sign-in that was made since', async () => {
    const { own, signIn } = await coreWorld({ connectors: [refusing().connector] });
    const id = await signIn();
    const old = await own.connect(id);
    await signIn(id);
    await expect(old.deals.get('d-1')).rejects.toThrow(CredentialsError);
    expect(await own.auth.status(id)).toBe('ready');
  });

  it('make the call throw also when the database cannot note it, and the operator hears of that', async () => {
    const { connector } = refusing();
    const first = await coreWorld({ connectors: [connector] });
    const id = await first.signIn();
    const update = async () => Promise.reject(new Error('The database is gone.'));
    const { own, log } = await coreWorld({
      connectors: [connector],
      storage: storageWith(first.storage, { update }),
    });
    await expect((await own.connect(id)).deals.get('d-1')).rejects.toThrow(CredentialsError);
    expect(log.of('connection_not_saved')).toEqual([{ connectionId: id, reason: 'The database is gone.' }]);
  });
});

describe('the timeout of a connector', () => {
  const request = { method: 'GET', url: 'https://api.example.com/x', operation: 'deal.get', retrySafe: false } as const;
  const accept = () => ({ kind: 'ok' }) as const;

  it('ends its calls and its sign-ins', async () => {
    const get: DealGet = async ({ http }) => {
      const sent = await http.text({ ...request, auth: 'grant' }, accept);
      return sent.ok ? { ok: true, value: deal() } : sent;
    };
    const signIn: DirectSignIn['signIn'] = async ({ http }) => {
      const sent = await http.text({ ...request, auth: 'none' }, accept);
      return sent.ok ? fail('auth_required', 'No.') : sent;
    };
    const versions = { v2: mockVersion({ features: { deal: features() }, objects: { deal: { get } } }) };
    const { connector } = signInConnector({ versions, timeoutMs: 900 }, { key: { fields: [], signIn } });
    const world = await coreWorld({ connectors: [connector], answer: () => 'never' });
    const crm = await world.own.connect(await world.signIn());
    const ended = async (work: Promise<object>) => {
      await world.clock.whenSleeping(900);
      world.clock.advance(900);
      return work;
    };
    expect(await ended(crm.deals.get('d-1'))).toMatchObject({ error: { code: 'timeout' } });
    expect(await ended(world.own.auth.key.create({}))).toMatchObject({ ok: false, error: 'unavailable' });
  });
});

describe('delete', () => {
  it('ends the sign-in at the CRM and forgets the connection, and can be repeated', async () => {
    const { own, signIn, storage } = await coreWorld();
    const id = await signIn();
    await own.auth.delete(id);
    expect(storage.rows.size).toBe(0);
    await expect(own.auth.status(id)).rejects.toThrow(UsageError);
    await own.auth.delete(id);
    await own.auth.delete('nonsense');
  });

  it.each([
    ['refuses', async () => fail('unavailable', 'The CRM is down.')],
    ['throws', async () => Promise.reject(new Error('Broken'))],
  ])('forgets the connection also when the revoke %s, and the operator hears of it', async (_, revoke) => {
    const { own, signIn, storage, log } = await coreWorld({ connectors: [signInConnector({}, { revoke }).connector] });
    const id = await signIn();
    await own.auth.delete(id);
    expect(storage.rows.size).toBe(0);
    expect(log.of('revoke_failed')).toMatchObject([{ connectionId: id }]);
  });

  it('does not wait longer than 20 seconds for the CRM', async () => {
    const revoke = async () => new Promise<never>(() => undefined);
    const { own, signIn, storage, clock } = await coreWorld({
      connectors: [signInConnector({}, { revoke }).connector],
    });
    const deleted = own.auth.delete(await signIn());
    await clock.whenSleeping(20_000);
    clock.advance(20_000);
    await deleted;
    expect(storage.rows.size).toBe(0);
  });

  it('forgets a connection that cannot be opened', async () => {
    const first = await coreWorld();
    const id = await first.signIn();
    const other = Buffer.alloc(32, 2).toString('base64');
    const { own, storage, log } = await coreWorld({ encryptionKey: other, shared: first.storage });
    await own.auth.delete(id);
    expect(storage.rows.size).toBe(0);
    expect(log.of('connection_not_ended')).toMatchObject([{ connectionId: id }]);
  });
});
