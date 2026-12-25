// Written from https://node-postgres.com/features/transactions, https://node-postgres.com/apis/pool,
// https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS and
// https://www.postgresql.org/docs/current/collation.html.
import { UsageError } from '@gimble/server';
import type { Entry, EntryContent, EntryKey, Storage } from '@gimble/server/app';

/** What is used of a pool or of one connection of the package `pg`. */
interface Queries {
  query: (sql: string, values?: (string | number)[]) => Promise<{ readonly rows: readonly Entry[] }>;
}

interface Connection extends Queries {
  on: (event: 'error', listener: () => void) => object;
  off: (event: 'error', listener: () => void) => object;
  release: (destroy: boolean) => void;
}

/** A `Pool` of the package `pg`. */
export interface PostgresPool extends Queries {
  connect: () => Promise<Connection>;
}

export interface PostgresStorageInput {
  /** The pool of the application, which also closes it. */
  readonly pool: PostgresPool;
  /** The table that `createTable` made, `crm_entries` unless another is given. A schema can stand before it. */
  readonly table?: string;
}

const defaultTable = 'crm_entries';
const columns = 'collection, id, owner, value, due_at AS "dueAt"';

/** The table as SQL names it. The name goes into the text of each query, so only plain names are taken. */
function quoted(table: string): string {
  if (!/^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/.test(table)) {
    throw new UsageError('Give the table a name of lower-case letters, digits and _, such as crm_entries.');
  }
  return table
    .split('.')
    .map((part) => `"${part}"`)
    .join('.');
}

/**
 * The SQL that makes the table, for a migration of the application. The texts sort by their bytes, whatever language
 * the database is set to.
 */
export function createTable(table: string = defaultTable): string {
  const name = quoted(table);
  return `CREATE TABLE ${name} (
  collection text COLLATE "C" NOT NULL,
  id text COLLATE "C" NOT NULL,
  owner text COLLATE "C" NOT NULL,
  value text NOT NULL,
  due_at text COLLATE "C" NOT NULL,
  PRIMARY KEY (collection, id)
);
CREATE INDEX ON ${name} (collection, owner, id);
CREATE INDEX ON ${name} (collection, due_at);
`;
}

type Work = (current: Entry) => Promise<EntryContent | undefined>;

/** Runs `work` on the locked row and saves what it gives. The row stays locked until the transaction ends. */
async function changeRow(client: Connection, name: string, { key, work }: { key: EntryKey; work: Work }) {
  const at = [key.collection, key.id];
  const locked = `SELECT ${columns} FROM ${name} WHERE collection = $1 AND id = $2 FOR UPDATE`;
  const [current] = (await client.query(locked, at)).rows;
  if (current === undefined) return false;
  const next = await work(current);
  await (next === undefined
    ? client.query(`DELETE FROM ${name} WHERE collection = $1 AND id = $2`, at)
    : client.query(`UPDATE ${name} SET value = $3, due_at = $4 WHERE collection = $1 AND id = $2`, [
        ...at,
        next.value,
        next.dueAt,
      ]));
  return true;
}

/** Runs `work` in a transaction of its own connection. A connection that failed is not used again. */
async function inTransaction<T>(pool: PostgresPool, work: (client: Connection) => Promise<T>) {
  const client = await pool.connect();
  // While no query runs, a lost connection is only an event, and one that nobody hears ends the process. The next query
  // fails then.
  const lost = () => undefined;
  client.on('error', lost);
  let broken = true;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    broken = false;
    return result;
  } finally {
    client.off('error', lost);
    // Closing a connection undoes its open transaction.
    client.release(broken);
  }
}

/** Keeps the entries of `createApp` in one table of a PostgreSQL database. */
export function postgresStorage({ pool, table = defaultTable }: PostgresStorageInput): Storage {
  const name = quoted(table);
  const rows = async (sql: string, values: (string | number)[]) => (await pool.query(sql, values)).rows;
  return {
    insert: async ({ collection, id, owner, value, dueAt }) => {
      const sql = `INSERT INTO ${name} (collection, id, owner, value, due_at) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING RETURNING id`;
      return (await rows(sql, [collection, id, owner, value, dueAt])).length === 1;
    },
    read: async ({ collection, id }) => {
      const [entry] = await rows(`SELECT ${columns} FROM ${name} WHERE collection = $1 AND id = $2`, [collection, id]);
      return entry;
    },
    change: async (key, work) => inTransaction(pool, async (client) => changeRow(client, name, { key, work })),
    list: async ({ collection, owner, after = '', limit }) =>
      rows(`SELECT ${columns} FROM ${name} WHERE collection = $1 AND owner = $2 AND id > $3 ORDER BY id LIMIT $4`, [
        collection,
        owner,
        after,
        limit,
      ]),
    due: async ({ collection, before, limit }) =>
      rows(`SELECT ${columns} FROM ${name} WHERE collection = $1 AND due_at < $2 ORDER BY due_at LIMIT $3`, [
        collection,
        before,
        limit,
      ]),
  };
}
