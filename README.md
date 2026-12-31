# @gimble/core

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble2&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble2)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/BlueRival/gimble/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/core)](https://badge.socket.dev/npm/package/@gimble/core)

**gimble reads and writes your customers' CRM data through one set of types, so the same code works whichever CRM
each customer uses.**

[Documentation and examples](https://bluerival.com/oss/gimble) |
[Change log](https://github.com/BlueRival/gimble/blob/main/CHANGELOG.md)

The next customer uses a different CRM than the last one, with its own API, its own sign-in and its own names for the
same records. gimble is for applications that link their customers' CRM accounts: users, organizations, contacts, leads,
deals, pipelines, tasks, notes, calls and meetings, custom fields included. This package is the part that is the same
for every CRM. Each CRM has its own connector package: Salesforce, HubSpot, Pipedrive, Zoho CRM, Dynamics 365 Sales and
Freshsales are on npm.

- **Typed:** every record, input and result has a TypeScript type and a zod schema that checks it at run time.
- **No throws for expected outcomes:** not found, refused, rate limited and unsupported come back as results.
- **Every sign-in in one form:** OAuth pages, keys and certificates, with tokens encrypted in your own database.
- **Any number of processes:** they share the work of keeping sign-ins alive through that database.
- **Both module systems:** ES modules, CommonJS and type declarations in one package.
- **One dependency:** zod.

<br clear="right">

## Install

```sh
npm install @gimble/core
```

Runs on Node.js 22.12 or newer. The package `gimble` is a short name for this one: it passes on the same functions.

## Quick start

A core is made from a storage, a transport and the connectors you use. This one keeps the sign-ins in PostgreSQL, serves
the sign-in pages in Express, and reaches HubSpot:

```js
import { createCore } from '@gimble/core';
import { ExpressTransport } from '@gimble/express';
import { HubSpot } from '@gimble/hubspot';
import { PostgresStorage } from '@gimble/storage-postgres';

const core = createCore({
  encryptionKey: process.env.GIMBLE_KEY,
  storage: new PostgresStorage({ url: process.env.DATABASE_URL }),
  transport: new ExpressTransport({
    app,
    publicUrl: 'https://app.example.com/crm',
    subpath: null,
    userId: (request) => request.session.userId,
  }),
  connectors: [new HubSpot()],
});
await core.start();

const hubspot = core.connector('hubspot');
const made = await hubspot.auth.key.create({ accessToken: 'the key of a customer' });
// { ok: true, id: '0197a3c0-...' }

if (made.ok) {
  const crm = await hubspot.connect(made.id);
  const page = await crm.contacts.list({ pageSize: 2 });
  // { ok: true, value: { items: [{ name: 'Ada Example', ... }, ...], nextCursor: '...' } }
}
```

## Packages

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

| Your own system | Package                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------- |
| Express         | [`@gimble/express`](https://github.com/BlueRival/gimble-express#readme)                   |
| PostgreSQL      | [`@gimble/storage-postgres`](https://github.com/BlueRival/gimble-storage-postgres#readme) |

For another database or web framework, write a class with the type `Storage` or `Transport`. The
[testkit](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md) has a check for each rule it must keep.

## Functions

| Function                                           | What it does                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| [`createCore`](#createcore)                        | Makes a core from a storage, a transport and connectors.           |
| [`core.start`, `core.stop`](#start-and-stop)       | Start and end its work.                                            |
| [`core.connectors`](#connectors)                   | Lists the connectors and the ways to sign in to each.              |
| [`core.connector`](#connector)                     | Gives one connector by its name.                                   |
| [`auth.oauth`](#authoauth)                         | Signs a person in to the CRM in the browser.                       |
| [`auth.key` and two more](#authkey)                | Sign in with a key, a client id and secret, or a certificate.      |
| [`auth.status`, `auth.delete`](#status-and-delete) | Tell whether a connection works, and end it.                       |
| [`connect`](#connect)                              | Opens a connection, to read and write its records.                 |
| [`CredentialsError`](#credentialserror)            | The error thrown when a person has to sign in again.               |
| [`UsageError`](#usageerror)                        | The error thrown when gimble is used in a way that can never work. |

## Usage

```ts
import { createCore } from '@gimble/core';
```

```js
const { createCore } = require('@gimble/core');
```

Every record, input and result type is exported, with the zod schema of the same name: for example `Contact`,
`ContactCreate`, `CrmError` and `Capabilities`. `Core`, `ConnectorHandle` and `Crm` are the types of what the functions
give. Connector authors import from `@gimble/core/connector`, and test with
[`@gimble/core/testkit`](https://github.com/BlueRival/gimble/blob/main/docs/testkit.md).

## createCore

```ts
const core = createCore({ encryptionKey, storage, transport, connectors, logger });
```

- `encryptionKey` is 32 random bytes as base64. Credentials are encrypted with it before they reach the storage. Keep it
  outside the database: without it, every customer has to sign in again.
- `storage`, `transport` and `connectors` are objects that you make, each with its own options. Two connectors with the
  same name throw a `UsageError`.
- `logger` is optional, and has the functions `debug`, `info`, `warn` and `error`. The event `call_failed` has what the
  CRM said, which can hold data of your customer. No event has a token or a key.

This command makes a key:

```sh
openssl rand -base64 32
```

## start and stop

```ts
await core.start();
// ...
await core.stop();
```

`start` starts the storage and the transport, and then renews sign-ins by itself: some CRMs end one that is not used for
weeks. One process or many can run, and each connection is renewed by one of them. It never keeps your process alive.

`stop` ends calls that are under way with the error code `aborted`, stores what has to be stored, and stops the transport
and the storage. Before `start` and after `stop`, the other functions throw a `UsageError`.

## connectors

```ts
core.connectors();
// [{ name: 'hubspot', displayName: 'HubSpot', auth: [
//   { method: 'oauth', flow: true, fields: [] },
//   { method: 'key', flow: false, fields: [{ key: 'accessToken', label: '...', type: 'secret', required: true }] },
// ] }]
```

Lists the connectors you passed in. `auth` has the ways to sign in that the CRM has and that you set up: without a client
id and secret, a connector does not list `oauth`. `fields` say what to ask a person before `create`. With `flow`, the
person then goes through a sign-in in the browser.

## connector

```ts
const hubspot = core.connector('hubspot');
```

Gives the functions of one connector. A name that is not in `connectors()` throws a `UsageError`.

## auth.oauth

```ts
const { id, url } = await hubspot.auth.oauth.create({
  userId: 'user-1',
  successUrl: 'https://app.example.com/settings/crm',
  failureUrl: 'https://app.example.com/settings/crm/failed',
});
// Send the browser to url. It ends at one of these:
// https://app.example.com/settings/crm?connectionId=0197a3c0-...
// https://app.example.com/settings/crm/failed?connectionId=0197a3c0-...&error=denied
```

Keep `id` with the customer it belongs to. gimble knows no customers, and gives no list of connections.

`userId` is the user of your application who starts the sign-in: a text that is not empty, or a number that is not 0. The
same user must be signed in when the browser opens `url` and when it comes back from the CRM. The `userId` option of the
transport says who that is.

| `error`         | What happened                                                |
| --------------- | ------------------------------------------------------------ |
| `user_mismatch` | The browser belongs to another user, or nobody is signed in. |
| `denied`        | The person refused at the CRM.                               |
| `expired`       | The sign-in took more than 30 minutes.                       |
| `failed`        | Anything else. The log says what.                            |

- `values` has the answers to the `fields` of the method, when it has any.
- `replace` takes an id you have, to sign in again for it. The old credentials work until the new sign-in is done.

## auth.key

```ts
const made = await freshsales.auth.key.create({ domain: 'example', apiKey: '...' });
// { ok: true, id: '0197a3c0-...' }
// { ok: false, error: 'rejected', issues: [{ path: 'apiKey', message: '...' }] }

await freshsales.auth.key.update(id, { domain: 'example', apiKey: '...' });
```

`auth.key` takes a key or token that a person copies from the CRM. `auth.clientCredentials` takes a client id and secret,
and `auth.certificate` a certificate. All three work the same way: the values are tried at the CRM, and stored when it
takes them. No browser is needed.

`rejected` means that the values are wrong, and `issues` name the fields. `unavailable` means that the CRM could not be
asked now. A way to sign in that `connectors()` does not list throws a `UsageError`.

## status and delete

```ts
await hubspot.auth.status(id); // 'pending', 'ready' or 'failed'
await hubspot.auth.delete(id);
```

`pending` means that the sign-in is not finished, and `failed` that a person has to sign in again. `delete` also ends the
sign-in at the CRM, when the CRM has a way to do that. An id that is gone already is no error.

## connect

```ts
const crm = await hubspot.connect(id);

const found = await crm.contacts.search({ field: 'email', value: 'ada@example.com' });
// { ok: true, value: { items: [{ id: '601', name: 'Ada Example', ... }] } }

const missing = await crm.contacts.get('999');
// { ok: false, error: { code: 'not_found', message: '...', retryable: false, reference: '...' } }
```

Opens a connection and sends nothing. `Crm` has the same type for every CRM: `users`, `organizations`, `contacts`, `leads`,
`deals`, `pipelines`, `tasks`, `calls`, `meetings`, `notes` and `emails`, each with `list`, `all`, `get`, `create`,
`update`, `delete`, `search` and `listDeleted`. `crm.fields.list` gives the fields of an account, custom ones included, and
`crm.capabilities` says what works on this connection. [The client page](https://bluerival.com/oss/gimble/client) shows
them in use.

Every call returns `{ ok: true, value }`, or `{ ok: false, error }` where `error.code` is one of the values of
`ErrorCode`. Tokens are renewed while you use it, and requests wait for the rate limits of the CRM. It needs no closing.

An id that the connector does not have, or whose sign-in is not finished, throws a `UsageError`.

## CredentialsError

```ts
try {
  await crm.contacts.list();
} catch (error) {
  if (!(error instanceof CredentialsError)) throw error;
  await askToSignInAgain(error.connectionId);
}
```

Thrown by `connect` and by every call on a `Crm` when the CRM no longer accepts the credentials, for example because an
administrator removed your app. Sign in again with `replace` or `update`, and the id works again.

## UsageError

```ts
try {
  core.connector('unknown');
} catch (error) {
  // error instanceof UsageError
}
```

Thrown for a use of gimble that can never work, such as options that are not valid. `issues` names each value that is
wrong, when there are several.

## Contribute

See [CONTRIBUTING.md](https://github.com/BlueRival/gimble/blob/main/CONTRIBUTING.md) for how to build, test and open a
pull request.

## Security

Report a vulnerability privately as [SECURITY.md](https://github.com/BlueRival/gimble/blob/main/SECURITY.md) describes.

## License

Apache License 2.0. If you need a different license, write to oss@bluerival.com and we will discuss the details.

See [LICENSE](https://github.com/BlueRival/gimble/blob/main/LICENSE) and [NOTICE](https://github.com/BlueRival/gimble/blob/main/NOTICE). Versions up to 0.0.209 keep the MIT license they were released
under.
