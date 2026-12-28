## What it does

`@gimble/storage-postgres` keeps what `createServer`, from `@gimble/server`, stores: the CRM connections of your
customers and the sign-ins in progress. Everything is encrypted before it reaches the database.

It locks one row while a sign-in is renewed, so two servers never use the same refresh token.

## Where it stands

It is on npm as `@gimble/storage-postgres`, an early preview at version 0.0.x, and its interface will change. Its tests
run against a real PostgreSQL.

## Read more

[The README](https://github.com/BlueRival/gimble-storage-postgres#readme) shows how to make the table
and pass the storage to `createServer`.
