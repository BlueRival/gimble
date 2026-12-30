import { describe, expect, it } from 'vitest';
import { createLifecycle } from '../../../src/core/lifecycle.js';

/** Parts that note what happens to them. `failing` is the one that fails, and `ended` runs when the upkeep ends. */
function setUp(failing?: string, ended: () => void = () => undefined) {
  const order: string[] = [];
  const does = (name: string) => async () => {
    order.push(name);
    if (name === 'upkeep.end') ended();
    return name === failing ? Promise.reject(new Error(`${name} failed`)) : Promise.resolve();
  };
  const lifecycle = createLifecycle({
    storage: { start: does('storage.start'), stop: does('storage.stop') },
    transport: { start: does('transport.start'), stop: does('transport.stop') },
    upkeep: () => {
      order.push('upkeep');
      return does('upkeep.end');
    },
  });
  return { lifecycle, order };
}

describe('the life of a core', () => {
  it('starts the storage first and stops it last', async () => {
    const { lifecycle, order } = setUp();
    await lifecycle.start();
    await lifecycle.stop();
    const started = ['storage.start', 'transport.start', 'upkeep'];
    expect(order).toEqual([...started, 'transport.stop', 'upkeep.end', 'storage.stop']);
  });

  it('works only between start and stop, and can be started again', async () => {
    const { lifecycle } = setUp();
    const work = () => lifecycle.run(async () => Promise.resolve('done'));
    await expect(work()).rejects.toThrow('The core is not running. Call start() first.');
    await lifecycle.start();
    expect(await work()).toBe('done');
    await expect(lifecycle.start()).rejects.toThrow('The core was started before.');
    await lifecycle.stop();
    await expect(work()).rejects.toThrow('The core is not running.');
    await lifecycle.start();
    expect(await work()).toBe('done');
    expect(lifecycle.signal().aborted).toBe(false);
  });

  it('aborts calls when it stops, and waits for work under way before the storage stops', async () => {
    const saving = Promise.withResolvers<undefined>();
    // The last thing to end before the storage may stop.
    const { lifecycle, order } = setUp(undefined, () => {
      saving.resolve(undefined);
    });
    await lifecycle.start();
    const signal = lifecycle.signal();
    const work = lifecycle.run(async () => {
      await saving.promise;
      order.push('saved');
    });
    await Promise.all([work, lifecycle.stop()]);
    expect(signal.aborted).toBe(true);
    expect(order.slice(-2)).toEqual(['saved', 'storage.stop']);
  });

  it('waits for work that fails too, and gives its error to whoever asked for it', async () => {
    const { lifecycle, order } = setUp();
    await lifecycle.start();
    const work = lifecycle.run(async () => Promise.reject(new Error('Broken')));
    await expect(work).rejects.toThrow('Broken');
    await lifecycle.stop();
    expect(order.at(-1)).toBe('storage.stop');
  });

  it.each(['storage.start', 'transport.start'])('is stopped when %s fails, and can be started again', async (part) => {
    const { lifecycle, order } = setUp(part);
    await expect(lifecycle.start()).rejects.toThrow(`${part} failed`);
    expect(order.at(-1)).toBe('storage.stop');
    await expect(lifecycle.start()).rejects.toThrow(`${part} failed`);
    await lifecycle.stop();
  });

  it('says why the start failed, also when the storage cannot be closed after it', async () => {
    const broken = async (part: string) => Promise.reject(new Error(`${part} failed`));
    const lifecycle = createLifecycle({
      storage: { start: async () => Promise.resolve(), stop: async () => broken('storage.stop') },
      transport: { start: async () => broken('transport.start'), stop: async () => Promise.resolve() },
      upkeep: () => async () => Promise.resolve(),
    });
    await expect(lifecycle.start()).rejects.toThrow('transport.start failed');
  });

  it('a stop during start waits for it, and two stops are one', async () => {
    const { lifecycle, order } = setUp();
    await Promise.all([lifecycle.start(), lifecycle.stop(), lifecycle.stop()]);
    expect(order.filter((name) => name === 'storage.stop')).toHaveLength(1);
    expect(order.at(-1)).toBe('storage.stop');
  });
});
