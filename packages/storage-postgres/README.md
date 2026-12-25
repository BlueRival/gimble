# @gimble/storage-postgres

Keeps the CRM connections of Gimble in a [PostgreSQL](https://www.postgresql.org) database. Gimble puts one interface in
front of many CRM systems. Its `createApp` links CRM accounts and encrypts what it stores; this package puts that text in
one table.

## Status

In development and not published. It is tested on PostgreSQL 17.

## Setup

```sh
npm install @gimble/server @gimble/storage-postgres pg
```

Make the table once, in a migration. `createTable()` gives the SQL:

```ts
import { createTable, postgresStorage } from '@gimble/storage-postgres';
import { Pool } from 'pg';

const pool = new Pool({ connectionString });
await pool.query(createTable());
```

Then pass the storage to [`createApp`](https://github.com/BlueRival/gimble/blob/main/README.md#createapp):

```ts
const app = createApp({ ...settings, storage: postgresStorage({ pool }) });
```

- The table is `crm_entries`. For another name, pass the same `table` to both: `createTable('crm.entries')` and
  `postgresStorage({ pool, table: 'crm.entries' })`.
- The database user needs to read, insert, update and delete rows of that table.
- The pool is yours: the package never closes it. Renewing a sign-in holds one of its connections until the CRM answers,
  so leave room for that.
- When your pool loses an idle connection, `pg` emits `error` on it. Listen for it, as
  [the documentation of `pg`](https://node-postgres.com/apis/pool#error) says, or the process ends.

Home page: https://bluerival.com/oss/gimble/storage-postgres
