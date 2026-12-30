// Takes the place of @gimble/storage-postgres in the example of the website. One process uses it, so it holds nothing.
export class PostgresStorage {
  #records = new Map();
  async start() {}
  async stop() {}
  credentials() {
    const records = this.#records;
    const raise = (record, changes = {}) => {
      const next = { ...record, ...changes, version: record.version + 1 };
      records.set(next.id, next);
      return next;
    };
    return {
      create: async (record) => void records.set(record.id, { ...record, version: 1 }),
      get: async (id) => records.get(id),
      update: async (id, version, changes) => {
        const record = records.get(id);
        return record?.version === version && raise(record, changes) !== undefined;
      },
      delete: async (id) => records.delete(id),
      claim: async (id) => (records.has(id) ? raise(records.get(id)) : undefined),
      claimDue: async () => [],
    };
  }
}
