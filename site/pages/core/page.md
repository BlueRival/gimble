## Add it to your app {#start}

The core stands between three parts that you choose: a storage for the sign-ins, a transport for your web framework, and a connector for each CRM. You make each part with its own options and hand it over.

```javascript Example of a gimble core
import { createCore } from '@gimble/core';
import { ExpressTransport } from '@gimble/express';
import { HubSpot } from '@gimble/hubspot';
import { PostgresStorage } from '@gimble/storage-postgres';
import express from 'express';

const app = express();
// Put your own sign-in here. It says who is signed in to your app.

const core = createCore({
  encryptionKey: process.env.GIMBLE_KEY,
  storage: new PostgresStorage({ url: process.env.DATABASE_URL }),
  transport: new ExpressTransport({
    app,
    publicUrl: 'https://app.example.com/crm',
    subpath: null,
    userId: (request) => request.session.userId,
  }),
  connectors: [
    new HubSpot({ clientId: process.env.HUBSPOT_CLIENT_ID, clientSecret: process.env.HUBSPOT_CLIENT_SECRET }),
  ],
});

await core.start();
app.listen(3000);
```

`GIMBLE_KEY` is 32 random bytes in base64. This command makes one:

```shell Make an encryption key
openssl rand -base64 32
```

If a proxy in front of your app changes the path, `subpath` is the path that reaches your app. Call `core.stop()` before your process ends.

## Let a customer sign in {#sign-in}

One customer has an administrator who can approve an app. The next one has only a key that somebody copied from a settings page. `connectors` lists the ways to sign in that each CRM has and that you set up, so your settings page can offer the right ones.

```javascript List the ways to sign in
core.connectors();
// [{ name: 'hubspot', displayName: 'HubSpot', auth: [{ method: 'oauth', flow: true, fields: [] }, ...] }]
```

With `flow`, a person signs in at the CRM in the browser. Send them to the `url` you get, and keep the `id` with the customer it belongs to.

```javascript Sign in at the CRM
const hubspot = core.connector('hubspot');

const { id, url } = await hubspot.auth.oauth.create({
  userId: 'user-1',
  successUrl: 'https://app.example.com/settings/crm',
  failureUrl: 'https://app.example.com/settings/crm/failed',
});
```

The browser ends at `successUrl` with the parameter `connectionId`, or at `failureUrl` with an `error` as well. Only the user who started the sign-in can finish it, within 30 minutes.

Without `flow`, ask for the `fields` in a form of your own. The key is tried at the CRM before it is stored.

```javascript Sign in with a key
const made = await hubspot.auth.key.create({ accessToken: 'the key of the customer' });
if (made.ok) console.log(made.id);
else console.log(made.issues.map((issue) => issue.message));
```

[The README](https://github.com/BlueRival/gimble#authoauth) lists every way to sign in and every error.

## Know which connections work {#connections}

When a customer writes that their CRM stopped syncing, the first thing to look up is whether their sign-in still works. `status` answers that for an id. `delete` ends the connection, and also the sign-in at the CRM when the CRM has a way to do that.

```javascript Check and end a connection
await hubspot.auth.status(id); // 'pending', 'ready' or 'failed'
await hubspot.auth.delete(id);
```

gimble knows no customers and no users. Your app decides who may use which id.

## Keep every sign-in alive {#renewal}

Some CRMs give a new refresh token at each renewal and refuse the old one. When two of your processes renew at the same moment, the customer can be locked out.

A started core takes a connection out of your database before it renews it, so one process does it and the others use the result. It also renews connections that nobody used for a week. One process or many can share this work, and nothing else has to run.

When only a person can help, `connect` and every call on the connection throw a `CredentialsError`. Start a sign-in with `replace`, and the same id works again.

```javascript Ask a customer to sign in again
import { CredentialsError } from '@gimble/core';

try {
  const crm = await hubspot.connect(id);
  await crm.contacts.list();
} catch (error) {
  if (!(error instanceof CredentialsError)) throw error;
  const again = await hubspot.auth.oauth.create({ userId, successUrl, failureUrl, replace: error.connectionId });
  await mailAdministrators(again.url);
}
```

## Databases {#databases}

The sign-ins stay in the database you already run. It holds credentials and what keeps them fresh, and no CRM records. Tokens and keys are encrypted with your key before they get there.

### PostgreSQL {#storage-postgres}

`@gimble/storage-postgres` keeps the sign-ins in one table, which it makes when the core starts. Its tests run against a real PostgreSQL. [Its README](https://github.com/BlueRival/gimble-storage-postgres#readme) describes the table.

```shell Install the PostgreSQL storage
npm install @gimble/core @gimble/storage-postgres
```

### Another database

A storage is a class with the type `Storage`. The testkit has [a check for each rule](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md#storagechecks) that it must keep.

## The package {#server}

`@gimble/core` holds the core, and the types of every record. The connector of a CRM adds what is special to it. `gimble` is a short name for the same package.

```shell Install gimble with a connector
npm install @gimble/core @gimble/hubspot
```

[The README](https://github.com/BlueRival/gimble#readme) describes each function.
