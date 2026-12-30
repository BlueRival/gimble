import type { JsonObject } from './json.js';

/**
 * Where Gimble keeps what must outlive a process. A package for a database exports a class of this. It takes its own
 * options, and knows nothing of connectors and transports.
 */
export interface Storage {
  /** Connects, and makes the tables it needs. Many processes can do so at the same time. */
  start: () => Promise<void>;
  /** Closes what `start` opened. */
  stop: () => Promise<void>;
  /**
   * Where the credentials of connections are kept. Gimble may ask for it before `start`, and uses it only after that.
   */
  credentials: () => CredentialStore;
}

/** The credentials of one connection, as they are stored. */
export interface Credential {
  /** A UUID v7, made by Gimble. */
  readonly id: string;
  /** The name of the connector. */
  readonly type: string;
  /** Encrypted by Gimble. A storage cannot read it. It can be longer than 100,000 characters. */
  readonly secret: string;
  /** What is not secret, such as the version of the CRM's API. */
  readonly options: JsonObject;
  /** When Gimble must look at it next, such as "2026-01-31T09:30:00.000Z". Null when it never has to. */
  readonly dueAt: string | null;
  /** 1 for a new record. Goes up by one at each claim and each update. */
  readonly version: number;
}

/** What an update can replace. A part that is absent stays as it is. */
export type CredentialChanges = Partial<Pick<Credential, 'secret' | 'options' | 'dueAt'>>;

/** How long a claim lasts. Both are moments such as "2026-01-31T09:30:00.000Z". */
export interface Hold {
  readonly now: string;
  readonly holdUntil: string;
}

/**
 * Keeps credentials, and gives each one to a single process at a time. A claimed record is held until the update that
 * follows, or until `holdUntil` when the process stops before it. The storage keeps that moment next to the record.
 */
export interface CredentialStore {
  /** Adds a record. An id that is there already is an error. */
  create: (record: Omit<Credential, 'version'>) => Promise<void>;
  get: (id: string) => Promise<Credential | undefined>;
  /**
   * Changes a record that still has this version, and ends the hold on it. Gives false when there is no such record or
   * its version is another one.
   */
  update: (id: string, version: number, changes: CredentialChanges) => Promise<boolean>;
  /** Gives false when there is no such record. */
  delete: (id: string) => Promise<boolean>;
  /** Takes one record. Gives undefined when there is none, or another process holds it. */
  claim: (id: string, hold: Hold) => Promise<Credential | undefined>;
  /**
   * Takes the records whose `dueAt` is `now` or earlier and that nobody holds, the ones that are due longest first, up
   * to `limit`. Two calls at the same time never get the same record.
   */
  claimDue: (query: Hold & { readonly limit: number }) => Promise<readonly Credential[]>;
}
