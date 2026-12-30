import type { Clock } from '../contract/services.js';
import { describe } from '../runtime/describe.js';

export interface CycleInput {
  readonly clock: Clock;
  /** A number from 0 up to 1. */
  readonly random: () => number;
  /** One round of work. Says whether it found any. */
  readonly round: () => Promise<boolean>;
  /** Hears of a round that failed. The next one comes anyway. */
  readonly failed: (reason: string) => void;
}

const shortestMs = 60_000;
const longestMs = 60 * 60_000;

/**
 * Runs rounds of work until the function it gives is called, which waits for the round under way. After each round
 * without work the wait doubles, up to an hour, and a random part of it is left out. So any number of idle processes
 * ask little of the storage, and they do not ask at the same moment.
 */
export function startCycle({ clock, random, round, failed }: CycleInput): () => Promise<void> {
  const stop = new AbortController();
  const { signal } = stop;
  const attempt = async (): Promise<boolean> => {
    try {
      return await round();
    } catch (error) {
      failed(describe(error));
      return false;
    }
  };
  const run = async (): Promise<void> => {
    let waitMs = shortestMs;
    for (;;) {
      await clock.sleep(waitMs * (1 - random() / 2), signal);
      if (signal.aborted) return;
      waitMs = (await attempt()) ? shortestMs : Math.min(waitMs * 2, longestMs);
    }
  };
  const ended = run();
  return async () => {
    stop.abort();
    return ended;
  };
}
