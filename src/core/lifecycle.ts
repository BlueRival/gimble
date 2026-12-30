import type { Storage } from '../contract/storage.js';
import type { Transport } from '../contract/transport.js';
import { UsageError } from '../contract/usage-error.js';

export interface LifecycleParts {
  readonly storage: Pick<Storage, 'start' | 'stop'>;
  readonly transport: Pick<Transport, 'start' | 'stop'>;
  /** Starts the upkeep, and gives the function that ends it. */
  readonly upkeep: () => () => Promise<void>;
}

/** Starts and stops the parts of the core in the right order. */
export interface Lifecycle {
  start: () => Promise<void>;
  /** Resolves when nothing is under way. */
  stop: () => Promise<void>;
  /** Does work that `stop` waits for. Throws `UsageError` when the core is not running. */
  run: <T>(work: () => Promise<T>) => Promise<T>;
  /** Aborts when the core stops. */
  signal: () => AbortSignal;
}

type Phase = 'stopped' | 'starting' | 'running' | 'stopping';

class CoreLifecycle implements Lifecycle {
  readonly #parts: LifecycleParts;
  readonly #underWay = new Set<Promise<void>>();
  #phase: Phase = 'stopped';
  #stopping = new AbortController();
  #changing: Promise<void> = Promise.resolve();
  #endUpkeep: (() => Promise<void>) | undefined;

  constructor(parts: LifecycleParts) {
    this.#parts = parts;
  }

  async start(): Promise<void> {
    if (this.#phase !== 'stopped') throw new UsageError('The core was started before. Call stop() first.');
    this.#phase = 'starting';
    const opening = this.#open();
    // Whoever called start() hears of a failure. stop() only waits.
    this.#changing = opening.catch(() => undefined);
    await opening;
  }

  async stop(): Promise<void> {
    await this.#changing;
    if (this.#phase === 'running') this.#changing = this.#close();
    await this.#changing;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.#phase !== 'running') throw new UsageError('The core is not running. Call start() first.');
    const doing = work();
    const ended = doing.then(
      () => undefined,
      () => undefined,
    );
    this.#underWay.add(ended);
    try {
      return await doing;
    } finally {
      this.#underWay.delete(ended);
    }
  }

  signal(): AbortSignal {
    return this.#stopping.signal;
  }

  async #open(): Promise<void> {
    const { storage, transport, upkeep } = this.#parts;
    try {
      await storage.start();
      this.#stopping = new AbortController();
      // From here on, because a browser can arrive as soon as the routes are there.
      this.#phase = 'running';
      await transport.start();
      this.#endUpkeep = upkeep();
    } catch (error) {
      this.#phase = 'stopped';
      await storage.stop().catch(() => undefined);
      throw error;
    }
  }

  async #close(): Promise<void> {
    const { storage, transport } = this.#parts;
    this.#phase = 'stopping';
    this.#stopping.abort();
    try {
      await transport.stop();
      await this.#endUpkeep?.();
      await Promise.all(this.#underWay);
    } finally {
      this.#phase = 'stopped';
      this.#changing = Promise.resolve();
      await storage.stop();
    }
  }
}

export function createLifecycle(parts: LifecycleParts): Lifecycle {
  return new CoreLifecycle(parts);
}
