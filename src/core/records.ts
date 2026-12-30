import type { JsonObject } from '../contract/json.js';
import type { Credential, CredentialStore } from '../contract/storage.js';
import { UsageError } from '../contract/usage-error.js';
import type { Environment } from '../runtime/environment.js';
import { describe } from '../runtime/describe.js';
import { Contents } from './contents.js';
import type { Vault } from './vault.js';

/** Names one connection. `type` is the name of its connector. */
export type Place = Pick<Credential, 'id' | 'type'>;

/** A stored connection, opened. */
export interface Kept {
  readonly contents: Contents;
  readonly options: JsonObject;
}

/** What to store. A part that is absent stays as it is. */
export interface Change {
  readonly contents?: Contents;
  readonly dueAt?: string | null;
}

/** Decides what to do with a record that nobody else can change meanwhile. */
export type Work = (kept: Kept) => Promise<Change | 'delete'>;

/** The stored connections, in the clear. */
export interface Records {
  add: (place: Place, record: Kept & { readonly dueAt: string | null }) => Promise<void>;
  /** Gives undefined when there is no such connection, or it belongs to another connector. */
  find: (place: Place) => Promise<Kept | undefined>;
  /** Throws `UsageError` when there is no such connection, or it belongs to another connector. */
  read: (place: Place) => Promise<Kept>;
  /**
   * Changes one record while no other process can. Gives false when it is not there. `claimed` is the record when this
   * process holds it already.
   */
  change: (place: Place, work: Work, claimed?: Credential) => Promise<boolean>;
  /**
   * Deletes a record after `before`, which nobody else can work on meanwhile. An id that is not there is not an error.
   * A record that cannot be opened is deleted without `before`. Throws `UsageError` when it belongs to another
   * connector.
   */
  remove: (place: Place, before: (kept: Kept) => Promise<void>) => Promise<void>;
  /** Takes records that are due. */
  claimDue: (limit: number) => Promise<readonly Credential[]>;
  /** What is in a record that was taken. */
  open: (credential: Credential) => Kept;
  /** Changes only when to look at a record again that was taken. It works for one that cannot be opened. */
  defer: (claimed: Credential, dueAt: string) => Promise<void>;
}

export interface RecordsParts {
  readonly env: Environment;
  readonly vault: Vault;
  readonly store: CredentialStore;
}

/** Longer than a CRM may take to answer, so that a hold runs out only when its process stopped. */
const holdMs = 60_000;
const [firstWaitMs, longestWaitMs] = [50, 1000];
const mostTries = 3;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class RecordKeeper implements Records {
  readonly #parts: RecordsParts;

  constructor(parts: RecordsParts) {
    this.#parts = parts;
  }

  async add({ id, type }: Place, { contents, options, dueAt }: Parameters<Records['add']>[1]): Promise<void> {
    const { store, vault } = this.#parts;
    await store.create({ id, type, secret: vault.seal({ id, type }, contents), options, dueAt });
  }

  async find({ id, type }: Place): Promise<Kept | undefined> {
    // An id from an address can be any text, and a database may refuse what is not a UUID.
    const credential = uuid.test(id) ? await this.#parts.store.get(id) : undefined;
    return credential?.type === type ? this.open(credential) : undefined;
  }

  async read(place: Place): Promise<Kept> {
    const kept = await this.find(place);
    if (kept === undefined) throw new UsageError(`${place.type} has no connection with the id "${place.id}".`);
    return kept;
  }

  async change(place: Place, work: Work, claimed?: Credential): Promise<boolean> {
    let held = claimed ?? (await this.#hold(place.id));
    for (let tries = 0; held !== undefined && tries < mostTries; tries += 1) {
      if (await this.#settle(held, work)) return true;
      held = await this.#hold(place.id);
    }
    if (held === undefined) return false;
    throw new Error(`The storage did not keep a change of the connection "${place.id}".`);
  }

  async remove({ id, type }: Place, before: (kept: Kept) => Promise<void>): Promise<void> {
    const { env, store } = this.#parts;
    const found = uuid.test(id) ? await store.get(id) : undefined;
    if (found === undefined) return;
    if (found.type !== type) throw new UsageError(`${type} has no connection with the id "${id}".`);
    const held = await this.#hold(id);
    if (held === undefined) return;
    try {
      await before(this.open(held));
    } catch (error) {
      env.logger.warn('connection_not_ended', { connector: type, connectionId: id, reason: describe(error) });
    }
    await store.delete(id);
  }

  claimDue(limit: number): Promise<readonly Credential[]> {
    return this.#parts.store.claimDue({ ...this.#newHold(), limit });
  }

  open(credential: Credential): Kept {
    return { contents: this.#parts.vault.open(credential, Contents), options: credential.options };
  }

  async defer({ id, version }: Credential, dueAt: string): Promise<void> {
    const { store } = this.#parts;
    if (await store.update(id, version, { dueAt })) return;
    // The work on it let go of it, so it has to be taken again.
    const held = await this.#hold(id);
    if (held !== undefined) await store.update(id, held.version, { dueAt });
  }

  #newHold() {
    const now = this.#parts.env.clock.now();
    return { now: new Date(now).toISOString(), holdUntil: new Date(now + holdMs).toISOString() };
  }

  /** Waits until this process has the record. Gives undefined when it is not there. */
  async #hold(id: string): Promise<Credential | undefined> {
    const { env, store } = this.#parts;
    const giveUpAt = env.clock.now() + 2 * holdMs;
    let waitMs = firstWaitMs;
    while (env.clock.now() < giveUpAt) {
      const mine = await store.claim(id, this.#newHold());
      if (mine !== undefined) return mine;
      if ((await store.get(id)) === undefined) return undefined;
      await env.clock.sleep(waitMs);
      waitMs = Math.min(waitMs * 2, longestWaitMs);
    }
    throw new Error(`Other processes kept the connection "${id}" for too long.`);
  }

  /** Does the work on a record that this process holds, and lets go of it. Gives false when the hold ran out. */
  async #settle(held: Credential, work: Work): Promise<boolean> {
    const { store, vault } = this.#parts;
    const { id, version } = held;
    try {
      const change = await work(this.open(held));
      if (change === 'delete') return await store.delete(id);
      const { contents, dueAt } = change;
      return await store.update(id, version, {
        ...(contents === undefined ? {} : { secret: vault.seal(held, contents) }),
        ...(dueAt === undefined ? {} : { dueAt }),
      });
    } catch (error) {
      await store.update(id, version, {});
      throw error;
    }
  }
}

export function createRecords(parts: RecordsParts): Records {
  return new RecordKeeper(parts);
}
