## Add it to your app {#start}

The server is for people and CRMs: the pages of a sign-in, the requests a CRM sends, and the upkeep between them. The rest of your code uses [a client](/oss/gimble/client) to read and write.

```javascript Example of a gimble server
import { routes } from '@gimble/express';
import { hubspot } from '@gimble/hubspot';
import { createServer } from '@gimble/server';
import { connect } from '@gimble/storage-postgres';
import express from 'express';

const storage = connect({ url: process.env.DATABASE_URL });
await storage.prepare();

const options = { clientId: process.env.HUBSPOT_CLIENT_ID, clientSecret: process.env.HUBSPOT_CLIENT_SECRET };

const server = createServer({
  publicUrl: 'https://app.example.com/crm',
  returnTo: 'https://app.example.com/settings',
  storage,
  keys: [Buffer.from(process.env.GIMBLE_KEY, 'base64')],
  target: async (name) => (name === 'hubspot' ? { connector: hubspot, options } : undefined),
});

const app = express();
// Put your own sign-in here. It says who is signed in to your app, and which customer they belong to.
app.use('/crm', routes(server, async (request) => ({ user: 'user-1', group: 'customer-1' })));
app.listen(3000);
```

`GIMBLE_KEY` is 32 random bytes in base64. `openssl rand -base64 32` makes one. To offer another CRM, install its connector and give it a name in `target`.

## Let a customer sign in {#sign-in}

Each CRM has its own sign-in: a page of its own, a key to paste, or an account to choose first. Your settings page handles two cases for all of them: go to an address, or show a form.

```javascript Connect button in the browser
async function connectCrm() {
  const response = await fetch('/crm/setups', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: 'hubspot' }),
  });
  const step = await response.json();
  if (step.kind === 'redirect') location.assign(step.url);
  if (step.kind === 'form') showForm(step.setupId, step.fields);
}
```

Send the answers of a form to `/crm/setups/<setupId>`. After the sign-in the browser returns to `returnTo`, with the id of the new connection in the address. [The README](https://github.com/BlueRival/gimble#createserver) lists every route.

A sign-in can be finished only by the person who started it, within 30 minutes. Tokens never reach the browser.

## See who is connected {#connections}

When a customer writes that their CRM stopped syncing, the first thing to look up is which account they linked and whether it still works. Every connection is in a group: any id of yours, such as a tenant.

```javascript List and end connections
const connections = await server.connections({ group: 'customer-1' });
for (const { connectionId, target, account, signInNeeded } of connections) {
  console.log(connectionId, target, account, signInNeeded);
}

const everyone = await server.allConnections(); // for a page that only you see

const [{ connectionId }] = connections;
await server.disconnect({ group: 'customer-1', connectionId });
```

Both lists come 100 at a time. One group never sees the connections of another.

## Keep every sign-in alive {#renewal}

Some CRMs give a new refresh token at each renewal and refuse the old one. When two of your servers renew at the same moment, the customer can be locked out.

The gimble server renews each connection under a lock in your database. One process does it, and the others wait for the result.

It also renews connections that nobody used for a week. One process or many can share this work, and nothing else has to run. When only a person can help, `onSignInNeeded` tells you which connection it is.

```javascript Ask a customer to sign in again
const server = createServer({
  ...settings,
  onSignInNeeded: async ({ group, connectionId }) => {
    await mailAdministrators(group, `/settings/crm/${connectionId}`);
  },
});
```

## Hear about changes {#changes}

Without webhooks, a deal that was won at 9 shows up in your app after the next sync. Each CRM reports changes in its own form and proves them in its own way. The server checks the proof and gives you one form.

```javascript Watch contacts and deals
const server = createServer({
  ...settings,
  onChanges: async ({ group, connectionId, changes }) => {
    // changes: [{ objectType: 'deal', id: '...', change: 'updated', ... }]
    await saveForLater(group, connectionId, changes);
  },
});

const watch = await server.watch({ group: 'customer-1', connectionId, objectTypes: ['contact', 'deal'] });
```

A watch that a CRM ends after some days is started again before then. [The table of the CRMs](/oss/gimble/crms#support) says which changes each one reports.

## Databases {#databases}

The connections stay in the database you already run. It holds credentials and what keeps them fresh, and no CRM records. Tokens and account names are encrypted with your key before they get there.

### PostgreSQL {#storage-postgres}

`@gimble/storage-postgres` keeps the connections in one table, which `prepare` makes and brings up to date. Its tests run against a real PostgreSQL. [Its README](https://github.com/BlueRival/gimble-storage-postgres#readme) describes the table.

```shell Install the PostgreSQL storage
npm install @gimble/server @gimble/storage-postgres
```

### Another database

A storage is an object with seven functions. The testkit has [a check for each rule](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md#storagechecks) that it must keep.

## The package {#server}

`@gimble/server` holds the server, the client, and the types of every record. The connector of a CRM adds what is special to it. `gimble` is a short name for the same package.

```shell Install gimble with a connector
npm install @gimble/server @gimble/hubspot
```

It is an early preview at version 0.0.x, and its interface will change. [The README](https://github.com/BlueRival/gimble#readme) describes each function.
