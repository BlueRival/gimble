/**
 * What an entry is about: a setup that is not finished, a connection, connector options of a customer, a watch, or the
 * watches of one account at a CRM.
 */
export type Collection = 'setup' | 'connection' | 'options' | 'watch' | 'account';

export interface EntryKey {
  readonly collection: Collection;
  /** Unique in its collection, whoever owns the entry. */
  readonly id: string;
}

/** The part of an entry that changes. */
export interface EntryContent {
  /** Encrypted text of any length. A storage never looks into it. */
  readonly value: string;
  /** A time in UTC such as `2026-01-31T09:00:00.000Z`, so sorting the text sorts the times. */
  readonly dueAt: string;
}

export interface Entry extends EntryKey, EntryContent {
  /** The id the application groups by, such as a tenant, or `*` for what belongs to no single group. */
  readonly group: string;
}

/**
 * Keeps the setups and connections of an application, and is all that its processes share. A package for a database
 * implements it, and passes every one of the `storageChecks` of the testkit. It has no clock and no key, and does not
 * know what a value holds.
 */
export interface Storage {
  /** Makes the table, or brings it up to date. Any number of processes may call it, at any time and at once. */
  prepare: () => Promise<void>;
  /** Adds an entry. Gives false, and changes nothing, when the key is taken. */
  insert: (entry: Entry) => Promise<boolean>;
  read: (key: EntryKey) => Promise<Entry | undefined>;
  /**
   * Runs `work` on the entry and saves what it gives, or deletes the entry when it gives undefined. It is alone on this
   * key in every process, from the read until the result is saved for good. It runs `work` at most once, and never
   * again after a failure. It gives false, without `work`, when there is no such entry. When `work` throws, the entry
   * stays as it was and `change` rejects with the same error. When the lock is lost, it saves nothing and rejects.
   * `work` never calls the storage: each lock may hold a connection to the database, and the pool of those has an end.
   */
  change: (key: EntryKey, work: (current: Entry) => Promise<EntryContent | undefined>) => Promise<boolean>;
  /** The entries of one group, or of all of them for undefined, sorted by id, that come after the id `after`. */
  list: (query: {
    readonly collection: Collection;
    readonly group: string | undefined;
    readonly after?: string;
    readonly limit: number;
  }) => Promise<readonly Entry[]>;
  /**
   * Takes entries of any group with a `dueAt` earlier than `before`, the earliest first, and sets their `dueAt` to
   * `until` in the same step. So no two processes get the same entry, and when a process ends, what it took comes back
   * after `until`. An entry that `change` is working on is left out, without a wait. The entries are given as saved.
   */
  claim: (query: {
    readonly collection: Collection;
    readonly before: string;
    readonly until: string;
    readonly limit: number;
  }) => Promise<readonly Entry[]>;
  /** Ends the connection to the database. */
  close: () => Promise<void>;
}
