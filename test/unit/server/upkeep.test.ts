import { describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../../src/contract/services.js';
import type { ConnectionRef } from '../../../src/server.js';
import { hourMs, world } from '../../support/server-world.js';

describe('maintain', () => {
  const weekMs = 7 * 24 * hourMs;

  it('renews a connection nobody used for a week once, on two servers, and deletes setups that ended', async () => {
    const { a, b, clock, count, rows, shown, signIn } = world();
    await signIn('c-1');
    await shown('POST', '/setups', { body: { target: 'crm' } });
    expect(await a.maintain()).toEqual({ renewed: 0, signInNeeded: [], failed: [], watchesFailed: [] });
    clock.advance(weekMs + 1);
    await Promise.all([a.maintain(), b.maintain()]);
    expect(count).toMatchObject({ refreshes: 1, refused: 0 });
    expect([...rows.values()].map(({ collection }) => collection)).toEqual(['connection']);
    expect((await a.maintain()).renewed).toBe(0);
  });

  it('names a connection that needs a person, until that person signs in again', async () => {
    const { a, clock, end, signIn } = world();
    const connectionId = await signIn('c-1');
    clock.advance(weekMs + 1);
    end();
    expect((await a.maintain()).signInNeeded).toEqual([{ group: 'acme', connectionId }]);
    expect(await a.connections({ group: 'acme' })).toMatchObject([{ connectionId, signInNeeded: true }]);
    expect((await a.maintain()).signInNeeded).toEqual([]);
  });

  it('takes the mark off a connection that a later refresh brought back', async () => {
    const { a, clock, end, signIn } = world();
    await signIn('c-1');
    clock.advance(weekMs + 1);
    end();
    await a.maintain();
    end(false);
    clock.advance(24 * hourMs + 1);
    expect((await a.maintain()).renewed).toBe(1);
    expect(await a.connections({ group: 'acme' })).toMatchObject([{ signInNeeded: false }]);
  });

  it('names a connection whose target is gone, and tries it again after a day', async () => {
    const { clock, server, signIn } = world();
    await signIn('c-1');
    const without = server({ target: async () => Promise.resolve(undefined) });
    clock.advance(weekMs + 1);
    expect((await without.maintain()).failed).toHaveLength(1);
    expect((await without.maintain()).failed).toHaveLength(0);
    clock.advance(24 * hourMs + 1);
    expect((await without.maintain()).failed).toHaveLength(1);
  });
});

describe('the upkeep of a server', () => {
  const weekMs = 7 * 24 * hourMs;

  it('renews each of many connections once, however many servers there are', async () => {
    const { clock, count, server, signIn } = world();
    for (let made = 0; made < 60; made += 1) await signIn(`c-${String(made)}`);
    clock.advance(weekMs + 1);
    const servers = Array.from({ length: 20 }, () => server());
    const did = await Promise.all(servers.map(async (one) => one.maintain()));
    expect(did.reduce((sum, { renewed }) => sum + renewed, 0)).toBe(60);
    expect(count).toMatchObject({ refreshes: 60, refused: 0 });
  });

  it('runs by itself until close, and tells the application who must sign in', async () => {
    const { clock, count, end, running, signIn } = world();
    const connectionId = await signIn('c-1');
    const told = Promise.withResolvers<ConnectionRef>();
    const one = running({
      onSignInNeeded: async (connection) => {
        told.resolve(connection);
        return Promise.resolve();
      },
    });
    end();
    clock.advance(weekMs + 1);
    expect(await told.promise).toEqual({ group: 'acme', connectionId });
    await one.close();
    expect((await one.connections({ group: 'acme' }))[0]?.signInNeeded).toBe(true);
    const { refused } = count;
    clock.advance(weekMs);
    expect(count.refused).toBe(refused);
  });

  it('tells the application once, and again when the application could not take it', async () => {
    const { clock, end, server, signIn } = world();
    await signIn('c-1');
    const onSignInNeeded = vi.fn(async () => Promise.resolve()).mockRejectedValueOnce(new Error('No mail today.'));
    const one = server({ onSignInNeeded });
    end();
    clock.advance(weekMs + 1);
    expect((await one.maintain()).failed).toHaveLength(1);
    clock.advance(hourMs);
    expect((await one.maintain()).signInNeeded).toHaveLength(1);
    clock.advance(25 * hourMs);
    expect((await one.maintain()).signInNeeded).toHaveLength(1);
    expect(onSignInNeeded).toHaveBeenCalledTimes(2);
  });

  it('goes on when the storage fails, and logs why', async () => {
    const { clock, running, storage } = world();
    const logged = Promise.withResolvers<object>();
    const error: Logger['error'] = (event, fields) => {
      logged.resolve({ event, ...fields });
    };
    const claim = async () => Promise.reject(new Error('The database is away.'));
    const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error };
    const one = running({ logger, storage: { ...storage, claim } });
    clock.advance(hourMs);
    expect(await logged.promise).toEqual({ event: 'maintenance_failed', reason: 'Error: The database is away.' });
    await one.close();
  });

  it('is not held up by one connection that fails, and logs why', async () => {
    const { clock, server, signIn, target } = world();
    await signIn('c-1');
    await signIn('c-2');
    const error = vi.fn<Logger['error']>();
    const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error };
    clock.advance(weekMs + 1);
    let asked = 0;
    const one = server({
      logger,
      target: async (name) => {
        asked += 1;
        return asked === 1 ? Promise.reject(new Error('Broken on purpose.')) : target(name);
      },
    });
    const did = await one.maintain();
    expect(did).toMatchObject({ renewed: 1, failed: [{ group: 'acme' }] });
    const reason = 'Error: Broken on purpose.';
    expect(error).toHaveBeenCalledExactlyOnceWith('maintenance_failed', expect.objectContaining({ reason }));
  });
});
