import type { Credential, CredentialStore, Hold, Storage } from '../index.js';

/** A stored record, and the moment until which one process has it. */
export interface Row {
  readonly record: Credential;
  readonly heldUntil: string | null;
}

const isFree = ({ heldUntil }: Row, { now }: Hold) => heldUntil === null || heldUntil <= now;

function take(rows: Map<string, Row>, { record }: Row, { holdUntil }: Hold): Credential {
  const taken = { ...record, version: record.version + 1 };
  rows.set(record.id, { record: taken, heldUntil: holdUntil });
  return taken;
}

function claimDue(rows: Map<string, Row>, hold: Hold, limit: number): readonly Credential[] {
  const due = [...rows.values()].flatMap((row) => {
    const { dueAt } = row.record;
    return dueAt !== null && dueAt <= hold.now && isFree(row, hold) ? [{ row, dueAt }] : [];
  });
  const first = due.toSorted((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, limit);
  return first.map(({ row }) => take(rows, row, hold));
}

const storeOf = (rows: Map<string, Row>): CredentialStore => ({
  create: async (record) => {
    if (rows.has(record.id)) throw new Error(`There is a record with the id "${record.id}" already.`);
    rows.set(record.id, { record: { ...record, version: 1 }, heldUntil: null });
    return Promise.resolve();
  },
  get: async (id) => Promise.resolve(rows.get(id)?.record),
  update: async (id, version, changes) => {
    const row = rows.get(id);
    if (row?.record.version !== version) return Promise.resolve(false);
    rows.set(id, { record: { ...row.record, ...changes, version: version + 1 }, heldUntil: null });
    return Promise.resolve(true);
  },
  delete: async (id) => Promise.resolve(rows.delete(id)),
  claim: async (id, hold) => {
    const row = rows.get(id);
    return Promise.resolve(row !== undefined && isFree(row, hold) ? take(rows, row, hold) : undefined);
  },
  claimDue: async ({ limit, ...hold }) => Promise.resolve(claimDue(rows, hold, limit)),
});

/** A storage in memory, for tests. It keeps the rules of `Storage`, and forgets everything with the process. */
export function memoryStorage() {
  const rows = new Map<string, Row>();
  const store = storeOf(rows);
  const storage: Storage = {
    start: async () => Promise.resolve(),
    stop: async () => Promise.resolve(),
    credentials: () => store,
  };
  const seen: ReadonlyMap<string, Row> = rows;
  return { rows: seen, storage };
}
