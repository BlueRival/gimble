## What it does

`@gimble/storage-postgres` keeps what `createApp`, from `@gimble/server/app`, stores: the CRM connections of your customers
and the sign-ins in progress. Everything is encrypted before it reaches the database.

It locks one row while a sign-in is renewed, so two servers never use the same refresh token.

## Where it stands

It is not on npm yet. Its tests run against a real PostgreSQL.

## Read more

[The README](https://github.com/BlueRival/gimble/blob/main/packages/storage-postgres/README.md) shows how to make the table
and pass the storage to `createApp`.
