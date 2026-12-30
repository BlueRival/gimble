import { describe, expect, it } from 'vitest';
import { coreWorld, signInConnector } from '../../support/core-world.js';

describe('a connection made from a key', () => {
  it('is stored under a new id and works at once, without a flow', async () => {
    const { own, storage } = await coreWorld();
    const [one, other] = [await own.auth.key.create({ apiKey: 'k-1' }), await own.auth.key.create({ apiKey: 'k-1' })];
    if (!one.ok || !other.ok) throw new Error('The key was refused');
    expect(one.id < other.id || one.id.slice(0, 13) === other.id.slice(0, 13)).toBe(true);
    expect(one.id).not.toBe(other.id);
    expect(await own.auth.status(one.id)).toBe('ready');
    expect(await (await own.connect(one.id)).deals.get('d-1')).toMatchObject({ ok: true });
    // A key never ends, so the upkeep has nothing to do for it.
    expect(storage.rows.get(one.id)?.record).toMatchObject({ dueAt: null, options: { version: 'v2' } });
  });

  it('is stored so that nobody can read the key', async () => {
    const { own, storage } = await coreWorld();
    await own.auth.key.create({ apiKey: 'very-secret-key' });
    const text = JSON.stringify([...storage.rows.values()]);
    expect(text).not.toContain('very-secret-key');
    expect(text).not.toContain(Buffer.from('very-secret-key').toString('base64').slice(0, 12));
    expect(text).not.toContain('Example Ltd');
  });

  it.each([
    ['is missing', {}, { error: 'rejected', issues: [{ path: 'apiKey', message: 'This answer is required.' }] }],
    ['is refused by the CRM', { apiKey: 'wrong' }, { error: 'rejected', issues: [{ path: '' }] }],
    ['cannot be checked now', { apiKey: 'later' }, { error: 'unavailable', issues: [{ path: '' }] }],
  ])('is not stored when the key %s', async (_, values, expected) => {
    const { own, storage } = await coreWorld();
    expect(await own.auth.key.create(values)).toMatchObject({ ok: false, ...expected });
    expect(storage.rows.size).toBe(0);
  });

  it('is not stored when the connector throws or gives what is no sign-in, and the operator hears why', async () => {
    const fields = [] as const;
    const broken = [
      { fields, signIn: async () => Promise.reject(new Error('Boom')) },
      { fields, signIn: async () => ({ ok: true as const, value: JSON.parse('{"credentials":{}}') }) },
    ];
    for (const key of broken) {
      const { own, storage, log } = await coreWorld({ connectors: [signInConnector({}, { key }).connector] });
      expect(await own.auth.key.create({})).toMatchObject({ ok: false, error: 'unavailable' });
      expect(storage.rows.size).toBe(0);
      expect(log.failures()).toMatchObject([{ operation: 'key.create' }]);
    }
  });
});

describe('a new key for a connection that is there', () => {
  it('takes the place of the old one, and of a sign-in that was under way', async () => {
    const { own, begin, comeBack } = await coreWorld();
    const { id, state } = await begin();
    expect(await own.auth.key.update(id, { apiKey: 'k-2' })).toEqual({ ok: true, id });
    expect(await own.auth.status(id)).toBe('ready');
    expect(await comeBack({ state, code: 'good' })).toEqual({ refused: true });
  });

  it('leaves the old one when it is refused', async () => {
    const { own, signIn } = await coreWorld();
    const id = await signIn();
    expect(await own.auth.key.update(id, { apiKey: 'wrong' })).toMatchObject({ ok: false, error: 'rejected' });
    expect(await own.auth.status(id)).toBe('ready');
  });

  it('throws for an id that this connector does not have', async () => {
    const { own } = await coreWorld();
    await expect(own.auth.key.update(crypto.randomUUID(), { apiKey: 'k-2' })).rejects.toThrow('has no connection');
  });

  it('throws when the connection is deleted while the CRM checks the key, and does not bring it back', async () => {
    const checking = Promise.withResolvers<undefined>();
    const asked = Promise.withResolvers<undefined>();
    const { key } = signInConnector().connector.auth;
    if (key === undefined) throw new Error('The connector has no key');
    const slow: typeof key.signIn = async (ctx, values) => {
      if (values['apiKey'] === 'k-2') {
        asked.resolve(undefined);
        await checking.promise;
      }
      return key.signIn(ctx, values);
    };
    const made = signInConnector({}, { key: { ...key, signIn: slow } });
    const { own, signIn, storage } = await coreWorld({ connectors: [made.connector] });
    const id = await signIn();
    const updated = own.auth.key.update(id, { apiKey: 'k-2' });
    await asked.promise;
    await own.auth.delete(id);
    checking.resolve(undefined);
    await expect(updated).rejects.toThrow(`The connection "${id}" was deleted while it was updated.`);
    expect(storage.rows.size).toBe(0);
  });
});
