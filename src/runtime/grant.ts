import { type Failure, fail, type Outcome } from '../contract/outcome.js';
import type { Clock } from '../contract/services.js';
import { type ConnectionData, Credentials } from '../model/connection.js';
import { bounded } from './bounded.js';
import { describe, describeIssues } from './describe.js';
import { parseInput } from './parse.js';

/** One connection as it is stored. */
export interface StoredConnection {
  readonly connection: ConnectionData;
  /** Whether the CRM no longer accepts the credentials. */
  readonly ended: boolean;
}

/**
 * Runs `work` on what is stored for one connection, and stores what it gives. Giving back the same object stores
 * nothing. It never runs twice at the same time for one connection, in any process. It does not run when the connection
 * was deleted.
 */
export type UpdateConnection = (work: (current: StoredConnection) => Promise<StoredConnection>) => Promise<void>;

export interface GrantSettings {
  readonly clock: Clock;
  readonly connection: ConnectionData;
  readonly update: UpdateConnection;
  /** Absent when the connector never refreshes. */
  readonly refresh?: ((credentials: Credentials, signal: AbortSignal) => Promise<Outcome<Credentials>>) | undefined;
}

/** Keeps the credentials of one open connection valid. */
export interface Grant {
  /** Credentials that are valid now. */
  current: () => Promise<Outcome<Credentials>>;
  /** Credentials that take the place of ones the CRM has just refused. */
  renew: (refused: Credentials) => Promise<Outcome<Credentials>>;
}

const skewMs = 120_000;
const refreshTimeoutMs = 20_000;

const signInAgain = fail('auth_required', 'The sign-in of this connection is no longer valid. Sign in again.');
const deleted = fail('auth_required', 'This connection was deleted.');
const otherAccount = fail(
  'validation_failed',
  'This connection was signed in to another account. Open it again with connect().',
);
const updateFailed = fail('unavailable', 'The storage failed, so the connection could not be saved.', {
  retryable: true,
});
const refreshTimedOut = fail('timeout', 'The CRM did not answer in time when the sign-in was renewed.', {
  retryable: true,
});
const refreshBroke = fail('internal', 'The connector failed when the sign-in was renewed.');

/** The same failure for a later call, which the operator has not heard about yet. */
function unreported({ error: { reference: _reported, ...error }, ...failure }: Failure): Failure {
  return { ...failure, error };
}

const tokenOf = (credentials: Credentials) =>
  credentials.kind === 'oauth' ? credentials.accessToken : credentials.apiKey;

function isSame(credentials: Credentials, other: Credentials | undefined): boolean {
  return other !== undefined && credentials.kind === other.kind && tokenOf(credentials) === tokenOf(other);
}

/** The refresh token of `old`, which stays valid when the CRM sends no new one (RFC 6749 section 6). */
function keptRefreshToken(old: Credentials, issued: Credentials): Partial<Credentials> {
  if (old.kind !== 'oauth' || issued.kind !== 'oauth' || issued.refreshToken !== undefined) return {};
  const { refreshToken, refreshTokenExpiresAt } = old;
  return {
    ...(refreshToken === undefined ? {} : { refreshToken }),
    ...(refreshTokenExpiresAt === undefined ? {} : { refreshTokenExpiresAt }),
  };
}

/** Checks what a refresh gave, and fills in what the CRM did not repeat. */
function complete(old: Credentials, issued: Credentials): Outcome<Credentials> {
  const checked = parseInput({ ...keptRefreshToken(old, issued), ...issued }, Credentials);
  if (checked.ok) return checked;
  const diagnostic = { message: describeIssues(checked.issues) };
  return { ...fail('response_invalid', 'The CRM sent new credentials that cannot be used.'), diagnostic };
}

class GrantKeeper implements Grant {
  readonly #settings: GrantSettings;
  #held: ConnectionData;
  /** Whether `#held` has credentials that are not stored yet. */
  #unsaved = false;
  /** Set once the grant can never work again. */
  #ended: Failure | undefined;
  #running: Promise<Outcome<Credentials>> | undefined;

  constructor(settings: GrantSettings) {
    this.#settings = settings;
    this.#held = settings.connection;
  }

  current(): Promise<Outcome<Credentials>> {
    return this.#obtain(undefined);
  }

  renew(refused: Credentials): Promise<Outcome<Credentials>> {
    return this.#obtain(refused);
  }

  async #obtain(refused: Credentials | undefined): Promise<Outcome<Credentials>> {
    while (this.#running !== undefined) {
      const shared = await this.#running;
      if (!shared.ok || !isSame(shared.value, refused)) return shared;
    }
    if (this.#ended !== undefined) return this.#ended;
    const { credentials } = this.#held;
    if (!this.#unsaved && this.#usable(refused)) return { ok: true, value: credentials };
    this.#running = this.#synchronize(refused).finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  #usable(refused: Credentials | undefined): boolean {
    const { credentials } = this.#held;
    if (isSame(credentials, refused)) return false;
    if (credentials.kind !== 'oauth' || credentials.accessTokenExpiresAt === undefined) return true;
    // A token that waits to be saved has just arrived, so a short life is no reason to ask for another one.
    const neededMs = this.#unsaved ? 0 : skewMs;
    return Date.parse(credentials.accessTokenExpiresAt) - this.#settings.clock.now() > neededMs;
  }

  /** Brings the credentials held here and the stored ones together, with a refresh when needed. */
  async #synchronize(refused: Credentials | undefined): Promise<Outcome<Credentials>> {
    // Set inside the update, which does not run its work for a connection that was deleted.
    const result: { outcome: Outcome<Credentials>; saves: boolean } = { outcome: deleted, saves: false };
    try {
      await this.#settings.update(async (stored) => {
        const merged = await this.#merge(stored, refused);
        result.outcome = merged.outcome;
        result.saves = merged.next !== stored;
        return merged.next;
      });
    } catch (error) {
      return { ...updateFailed, diagnostic: { message: describe(error) } };
    }
    if (result.saves) this.#unsaved = false;
    return result.outcome;
  }

  /** The work inside `update`: decides what to store. It gives back `stored` itself when there is nothing new. */
  async #merge(
    stored: StoredConnection,
    refused: Credentials | undefined,
  ): Promise<{ readonly outcome: Outcome<Credentials>; readonly next: StoredConnection }> {
    const { connection } = stored;
    if (connection.tenant.tenantId !== this.#held.tenant.tenantId) return { outcome: otherAccount, next: stored };
    this.#adopt(stored);
    const failure = this.#ended ?? (this.#usable(refused) ? undefined : await this.#refresh());
    const { credentials, revision } = this.#held;
    const outcome: Outcome<Credentials> = failure ?? { ok: true, value: credentials };
    if (this.#unsaved) return { outcome, next: { connection: { ...connection, credentials, revision }, ended: false } };
    return { outcome, next: this.#ended === undefined || stored.ended ? stored : { connection, ended: true } };
  }

  /** Takes over what is stored, unless the credentials held here are newer. */
  #adopt({ connection, ended }: StoredConnection): void {
    const isNewer = connection.authorizationId !== this.#held.authorizationId;
    if (!isNewer && connection.revision < this.#held.revision) return;
    this.#held = connection;
    this.#unsaved = false;
    if (ended) this.#ended = signInAgain;
  }

  /** Gets new credentials from the CRM and holds them. Returns why not when that fails. */
  async #refresh(): Promise<Failure | undefined> {
    const { credentials, revision } = this.#held;
    const answered = await this.#ask(credentials);
    const issued = answered.ok ? complete(credentials, answered.value) : answered;
    if (issued.ok) {
      this.#held = { ...this.#held, credentials: issued.value, revision: revision + 1 };
      this.#unsaved = true;
      return undefined;
    }
    if (issued.error.code === 'auth_required') this.#ended = unreported(issued);
    return issued;
  }

  async #ask(credentials: Credentials): Promise<Outcome<Credentials>> {
    const { refresh, clock } = this.#settings;
    if (refresh === undefined || credentials.kind !== 'oauth') return signInAgain;
    try {
      const ended = await bounded(clock, { timeoutMs: refreshTimeoutMs }, (signal) => refresh(credentials, signal));
      return ended.kind === 'done' ? ended.value : refreshTimedOut;
    } catch (error) {
      // Thrown on, it would look as if the storage had failed.
      return { ...refreshBroke, diagnostic: { message: describe(error) } };
    }
  }
}

export function createGrant(settings: GrantSettings): Grant {
  return new GrantKeeper(settings);
}
