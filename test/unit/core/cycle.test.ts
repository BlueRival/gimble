import { describe, expect, it } from 'vitest';
import { startCycle } from '../../../src/core/cycle.js';
import { fakeClock } from '../../../src/testkit/fake-clock.js';

const minuteMs = 60_000;

/** A cycle whose rounds give what is asked of them, in turn, and then find nothing. */
function world(rounds: readonly (boolean | Error)[], fraction = 0) {
  const clock = fakeClock();
  const reasons: string[] = [];
  let count = 0;
  const round = async () => {
    const came = rounds[count] ?? false;
    count += 1;
    return came instanceof Error ? Promise.reject(came) : Promise.resolve(came);
  };
  const stop = startCycle({ clock, random: () => fraction, round, failed: (reason) => reasons.push(reason) });
  /** Waits until the cycle sleeps for so many minutes, and lets that time pass. */
  const pass = async (minutes: number) => {
    await clock.whenSleeping(minutes * minuteMs);
    clock.advance(minutes * minuteMs);
  };
  return { clock, count: () => count, pass, reasons, stop };
}

describe('the cycle of the upkeep', () => {
  it('waits twice as long after each round without work, up to an hour, and a minute after work', async () => {
    const { clock, count, pass } = world([false, false, false, false, false, false, false, true]);
    for (const minutes of [1, 2, 4, 8, 16, 32, 60, 60]) await pass(minutes);
    await clock.whenSleeping(minuteMs);
    expect(count()).toBe(8);
  });

  it('leaves out a random part of a wait, so that many processes do not come at once', async () => {
    const { clock, pass } = world([], 0.5);
    await pass(0.75);
    await clock.whenSleeping(1.5 * minuteMs);
  });

  it('goes on after a round that failed, and says why it failed', async () => {
    const { clock, pass, reasons } = world([new Error('The database is away.'), true]);
    await pass(1);
    await pass(2);
    await clock.whenSleeping(minuteMs);
    expect(reasons).toEqual(['Error: The database is away.']);
  });

  it('ends at once while it waits, and does nothing afterwards', async () => {
    const { clock, count, stop } = world([true]);
    await stop();
    clock.advance(60 * minuteMs);
    expect(count()).toBe(0);
  });

  it('ends only after the round that is under way', async () => {
    const clock = fakeClock();
    const [begun, release] = [Promise.withResolvers<undefined>(), Promise.withResolvers<boolean>()];
    const order: string[] = [];
    const round = async () => {
      begun.resolve(undefined);
      await release.promise;
      order.push('round');
      return true;
    };
    const stop = startCycle({ clock, random: () => 0, round, failed: () => undefined });
    clock.advance(minuteMs);
    await begun.promise;
    const stopped = stop().then(() => order.push('stopped'));
    release.resolve(true);
    await stopped;
    expect(order).toEqual(['round', 'stopped']);
  });
});
