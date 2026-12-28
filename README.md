# @gimble/server

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble2&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble2)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/BlueRival/gimble/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/server)](https://badge.socket.dev/npm/package/@gimble/server)

**gimble reads and writes your customers' CRM data through one set of types, so the same code works whichever CRM
each customer uses.**

[Documentation and examples](https://bluerival.com/oss/gimble) |
[Change log](https://github.com/BlueRival/gimble/blob/main/CHANGELOG.md)

gimble is for applications that link their customers' CRM accounts: users, companies, contacts, leads, deals,
pipelines, tasks, notes, calls and meetings, custom fields included. This package is the part that is the same for
every CRM. Each CRM has its own connector package. It is at version 0.0.x, and its interface will
change. The six connectors are on npm too. Five are checked by hand against test accounts. The one for Dynamics 365 Sales
**has not run against a real environment yet**.

- **Typed:** every record, input and result has a TypeScript type and a zod schema that checks it at run time.
- **No throws for expected outcomes:** not found, refused, rate limited and unsupported come back as results.
- **Stateless:** gimble keeps no data. Your application stores each connection and passes it in.
- **Both module systems:** ES modules, CommonJS and type declarations in one package.
- **One dependency:** zod.

<br clear="right">

## Install

```sh
npm install @gimble/server
```

Runs on Node.js 22.12 or newer. The package `gimble` is a short name for this one: it passes on the same functions.

## Quick start

A client is one connection to a customer's CRM account, opened. This function lists contacts, whichever CRM is behind it:

```ts
import type { Client } from '@gimble/server';

async function firstContactNames(client: Client): Promise<string[]> {
  const page = await client.contacts.list({ pageSize: 2 });
  // page: { ok: true, value: { items: [{ name: 'Ada Example', ... }, ...], nextCursor: '...' } }
  if (!page.ok) return [];
  return page.value.items.map((contact) => contact.name);
  // ['Ada Example', 'Ben Sample']
}
```

## Connectors

Each connector's README says how to set it up: what to register with the vendor, the scopes, the options and the code.
[What each CRM supports](https://bluerival.com/oss/gimble/crms) compares them function by function.

| CRM                | Setup                                                                                      | How accounts are linked             |
| ------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------- |
| Salesforce         | [`@gimble/salesforce`](https://github.com/BlueRival/gimble-salesforce-connector#setup)     | An external client app, OAuth       |
| HubSpot            | [`@gimble/hubspot`](https://github.com/BlueRival/gimble-hubspot-connector#setup)           | An app with OAuth, or a service key |
| Pipedrive          | [`@gimble/pipedrive`](https://github.com/BlueRival/gimble-pipedrive-connector#setup)       | An app with OAuth, or an API token  |
| Zoho CRM           | [`@gimble/zoho-crm`](https://github.com/BlueRival/gimble-zoho-crm-connector#setup)         | A server-based client, OAuth        |
| Dynamics 365 Sales | [`@gimble/dynamics-365`](https://github.com/BlueRival/gimble-dynamics-365-connector#setup) | A Microsoft Entra ID app, OAuth     |
| Freshsales         | [`@gimble/freshsales`](https://github.com/BlueRival/gimble-freshsales-connector#setup)     | An API key                          |

## Functions

| Function                            | What it does                                                         |
| ----------------------------------- | -------------------------------------------------------------------- |
| [`startSetup`](#startsetup)         | Starts to link a customer's CRM account and gives the first step.    |
| [`continueSetup`](#continuesetup)   | Takes the answers to a step and gives the next, until it is `ready`. |
| [`connect`](#connect)               | Opens a saved connection and gives a client for it.                  |
| [`inspect`](#inspect)               | Tells what is in a saved connection, without its credentials.        |
| [`change`](#change)                 | Gives a saved connection with another connector version or limits.   |
| [`renew`](#renew)                   | Keeps the sign-in of an unused connection alive.                     |
| [`revoke`](#revoke)                 | Ends the sign-in at the CRM.                                         |
| [`receiveChanges`](#receivechanges) | Reads a request in which a CRM says that records have changed.       |
| [`createLimiter`](#createlimiter)   | Makes a rate limiter that handles of the same account can share.     |
| [`createServer`](#createserver)     | Sign-in routes and stored connections for your server. Optional.     |
| [`UsageError`](#usageerror)         | The error thrown when gimble is used in a way that can never work.   |

## Usage

```ts
import { connect, startSetup } from '@gimble/server';
```

```js
const { connect, startSetup } = require('@gimble/server');
```

Every record, input and result type is exported, with the zod schema of the same name: for example `Contact`,
`ContactCreate`, `CrmError`, `Capabilities` and `SetupStep`. `Client` is the type of an open connection. Connector
authors import from `@gimble/server/connector`, and test with
[`gimble/testkit`](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md).

Every function that can fail for an expected reason returns a `Result`: `{ ok: true, value }`, or
`{ ok: false, error }` where `error.code` is one of the values of `ErrorCode`.

## startSetup

```ts
const step = await startSetup({ connector, options, returnUrl: 'https://app.example.com/crm/return' });
// { ok: true, value: { kind: 'redirect', setupId: '...', setup: '...', url: 'https://...' } }
```

Starts to link one CRM account. The step is a `form` to show, a `redirect` to the CRM's sign-in page, or `ready` with
the saved connection. Keep `setup` on your server, tied to the signed-in user, and never send it to a browser. Pass
`connection` to sign in again for a connection that exists. Connector options that are not valid throw `UsageError`.

## continueSetup

```ts
const next = await continueSetup({ connector, options, setup, input: { code: '...', state: '...' } });
// { ok: true, value: { kind: 'ready', connection: '...' } }
```

Takes the answers to the last step (form fields, or the query of the return URL) and gives the next step. Store the
`connection` of the `ready` step; it holds the credentials, so keep it as a secret. A setup expires, and an expired
or tampered `setup` returns an error result.

## connect

```ts
const opened = await connect({
  connector,
  options,
  connection: saved,
  update: (work) => store.update(connectionId, work),
});
// { ok: true, value: crm }
```

Opens a saved connection and sends nothing. The value is a `Crm`: a `Client`, and [`changes`](#receivechanges) to start
a watch. With [`createServer`](#createserver) you call `server.open` instead. `update` runs `work` on the newest saved connection and saves what it
returns, one at a time per connection, so a token refresh is never lost. Optional: `fetch`, `clock`, `logger`,
`hooks`, `limiter` and `fieldCacheTtlMs` (10 minutes by default). Call `crm.close()` when done with the handle.

## inspect

```ts
const summary = inspect({ connector, options, connection: saved });
// { ok: true, value: { connectorId: '...', connectorVersion: '...', ... } }
```

Tells the operator what a saved connection holds. It never gives credentials and sends nothing.

## change

```ts
const changed = change({ connector, options, connection: saved, version: '2' });
// { ok: true, value: '<new saved connection>' }
```

Gives a new saved connection with another connector version or other limits, and sends nothing. Save it inside
`update`, so it cannot overwrite a token refresh. Open handles keep what they have.

## renew

```ts
const renewed = await renew({ connector, options, connection: saved, update });
// { ok: true, value: undefined }
```

Refreshes the access token when it has ended, and reads no record. Some CRMs end a sign-in that is not used for weeks,
so call it about once a week for connections nobody uses. The error code `auth_required` means that a person must sign
in again.

## revoke

```ts
const ended = await revoke({ connector, options, connection: saved });
// { ok: true, value: undefined }
```

Ends the sign-in at the CRM. Deleting the saved connection is up to your application.

## receiveChanges

A CRM can call your application when records change. Start a watch, and store what it gives under its `watchId`:

```ts
const started = await crm.changes.watch({ address: 'https://app.example.com/crm/changes', objectTypes: ['contact'] });
if (started.ok) await saveWatch(started.value.watchId, started.value.watch);
```

Then pass every request that arrives at that address to `receiveChanges`, with its body as bytes, unchanged:

```ts
const received = await receiveChanges({ connector, options, request: { method, url, headers, body }, findWatch });
```

- `findWatch` gets a `watchId` and returns the stored watch, or `undefined`.
- Each change has the `tenantId`, `objectType`, `id` and `change` of a record, and never its data. Read the record with
  `get`.
- When it succeeds, store the changes, answer with status 200, and do your work after that. Answer with 401 when the
  error code is `permission_denied`, since the request does not come from the CRM, and with 500 for any other error, so
  that the CRM can send it again.
- When a watch has `steps`, show them to an administrator of the CRM account, who sets the changes up by hand. They hold
  the secret of the watch, so show them to nobody else.
- When a watch has an `endsAt`, start one that `replaces` it before then.
- A change can arrive twice, late or not at all, so also list with `modifiedSince` now and then.
- `crm.capabilities()` says which changes a connection can report. `crm.changes.stop({ watch })` ends a watch.

## createLimiter

```ts
const limiter = createLimiter();
const crm = await connect({ connector, options, connection: saved, update, limiter });
```

Makes a limiter that counts requests in memory. Pass the same limiter to every handle of one CRM account in a
process, so they share its rate limits. It does not count across processes.

## createServer

The other functions leave the web pages and the database to you. `createServer` does that part: it answers the requests
of a sign-in, encrypts and stores the connections, and keeps their sign-ins alive. It is optional.

```ts
import { createServer } from '@gimble/server';
import { connect } from '@gimble/storage-postgres';

const storage = connect({ url: process.env.DATABASE_URL });
await storage.prepare();

const server = createServer({
  publicUrl: 'https://app.example.com/crm',
  returnTo: 'https://app.example.com/settings',
  storage,
  keys: [key],
  target: async (name, group) => targets[name],
});

const response = await server.handle(request, { user: 'user-1', group: 'customer-1' });
const opened = await server.open({ group: 'customer-1', connectionId });
if (opened.ok) await opened.value.contacts.list();
```

- `publicUrl` is the address your server passes to `handle`. Register `<publicUrl>/callback` with the CRM as the redirect
  address. After a sign-in the browser goes to `returnTo` with `connection`, `setup` or `error` in its query.
- `storage` keeps text in your database.
  [`@gimble/storage-postgres`](https://github.com/BlueRival/gimble-storage-postgres#readme) does so
  in PostgreSQL. For another database, write one with the `Storage` type, and test it with `storageChecks` from
  `@gimble/server/testkit`.
- `keys` are `Uint8Array`s of 32 random bytes. The first encrypts and all of them decrypt. To change the key, put the new
  one first and keep the old one. Without its key a stored connection is lost, so keep the keys outside the database.
- `target` gives the connector and options for a name, or `undefined` when that group may not use it.
- `handle` takes a web `Request` and the person who is signed in to your application, or `undefined` for nobody. `group`
  is any id of yours of 1 to 255 characters, such as a tenant. The connection that the person makes belongs to it.
  With Express, [`@gimble/express`](https://github.com/BlueRival/gimble-express#readme) calls it.

| Request                   | What it does                                                            |
| ------------------------- | ----------------------------------------------------------------------- |
| `POST /setups`            | Starts to link an account: `{ "target": "crm" }`. Gives the first step. |
| `GET /setups/:id`         | Gives the step a setup is at.                                           |
| `POST /setups/:id`        | Takes the answers to a form and gives the next step.                    |
| `GET /callback`           | Takes the browser back from the CRM.                                    |
| `GET /connections`        | Lists the connections of the group.                                     |
| `POST /changes`           | Takes the changes a CRM reports, when you pass `onChanges`.             |
| `DELETE /connections/:id` | Ends the sign-in at the CRM and deletes the connection.                 |

`server.connections({ group })` gives the connections of one group, 100 at a time, and `after` takes the last id of a page
to give the next one. `server.allConnections()` gives those of all groups, for a page that only you see.

Everything that one server opens for a CRM account counts toward the rate limits of that account together. Several
processes do not know of each other: pass a `limiter` of your own to `createServer` to count across them.

A connection stays when the CRM cannot be reached to end its sign-in. Add `?force=true` to delete it anyway.

When customers bring a client id of their own, store it with
`server.options.set({ group, target: 'crm', options: { clientId, clientSecret } })`. It is checked with the connector,
encrypted, and passed to your `target` function as its third argument, `own`. `server.options.list({ group })` gives the
names of the targets, and `server.options.delete({ group, target })` removes the options of one. Connections made with a
client id need the same one to stay alive.

To hear about changes, pass `onChanges` to `createServer` and start a watch:

```ts
const server = createServer({ ...settings, onChanges: async ({ group, connectionId, changes }) => store(changes) });
const started = await server.watch({ group: 'customer-1', connectionId, objectTypes: ['contact', 'deal'] });
```

The CRM then calls `POST <publicUrl>/changes`, which must be reachable from the internet. Pass these requests to `handle`
with their body unread. `onChanges` stores the changes and leaves longer work for later. When it throws, the CRM is told
to send them again. [`receiveChanges`](#receivechanges) says what a change holds and what `steps` are.
`server.unwatch({ group, connectionId })` ends the watch. For a CRM that has one address for all accounts, set
`<publicUrl>/changes?target=<name>` as that address in your app at the CRM.

The server renews connections that nobody used for a week, starts watches again before they end, and deletes setups that
ended. It does so by itself, and one process or many can share the work through the storage. Pass `onSignInNeeded` to hear
of a connection that works again only after a person signs in. `await server.close()` ends this work.

On a host that stops your process between requests, call `server.maintain()` about once an hour.

## UsageError

```ts
try {
  await startSetup({ connector, options: {}, returnUrl });
} catch (error) {
  // error instanceof UsageError: the connector options are not valid
}
```

Thrown only for a use of gimble that can never work, such as connector options that are not valid. Expected
outcomes are results, never throws.

## Contribute

See [CONTRIBUTING.md](https://github.com/BlueRival/gimble/blob/main/CONTRIBUTING.md) for how to build, test and open a
pull request.

## Security

Report a vulnerability privately as [SECURITY.md](https://github.com/BlueRival/gimble/blob/main/SECURITY.md) describes.

## License

[MIT](https://github.com/BlueRival/gimble/blob/main/LICENSE)
