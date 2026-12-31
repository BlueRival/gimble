# @gimble/core/testkit

`@gimble/core/testkit` tests a gimble connector against the connector contract, without sending a request or waiting.

It is for people who write a connector: the package that lets [gimble](https://www.npmjs.com/package/@gimble/core) talk to
one CRM. It also tests a [storage](#storagechecks) for another database, and a [transport](#transportchecks) for another
web framework. An application that uses gimble does not need it.

- **One suite for every connector:** the same checks run on each connector and on each version of it.
- **No network:** the CRM's responses come from fixture files.
- **No waiting:** retries and rate limits run on a mock clock.
- **Any test framework:** the suite returns a report, and your test asserts on it.

It is part of the `@gimble/core` package, so there is nothing more to install. An application that does not import it does not
load it.

## Quick start

This is the whole contract test of a connector, here with vitest:

```javascript
import { fileURLToPath } from 'node:url';
import { contractChecks, loadFixtures, runConnectorContract } from '@gimble/core/testkit';
import { expect, test } from 'vitest';
import { MyCrm } from '../src/index.js';

const fixtures = await loadFixtures(fileURLToPath(new URL('./fixtures', import.meta.url)));
const connector = new MyCrm({ clientId: 'client-1', clientSecret: 'secret-1' });
const report = await runConnectorContract({ connector, fixtures });

test.each(contractChecks)('the connector passes the %s check', (check) => {
  expect(report.filter((result) => result.check === check && !result.passed)).toEqual([]);
});
```

A failed check says what is wrong:

```javascript
// { check: 'sign_in', passed: false, message: 'the way to sign in "key" has no fixture sign-in/key.json.' }
```

## Functions

| Export                                          | What it does                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| [`runConnectorContract`](#runconnectorcontract) | Runs every contract check on a connector and returns a report.        |
| [`contractChecks`](#runconnectorcontract)       | The name of every check, in the order of the report.                  |
| [`loadFixtures`](#loadfixtures)                 | Reads a folder of fixture files and checks each one.                  |
| [`mockFetch`](#mockfetch-and-json)              | A `fetch` that answers with what you give it and keeps every request. |
| [`json`](#mockfetch-and-json)                   | Makes a JSON response for `mockFetch`.                                |
| [`fakeClock`](#fakeclock)                       | A clock that moves only when the test moves it.                       |
| [`generate`](#generate)                         | Makes sample records that fit what a connection supports.             |
| [`storageChecks`](#storagechecks)               | What a storage must do, one check for each rule.                      |
| [`transportChecks`](#transportchecks)           | What a transport must do, one check for each rule.                    |

## Usage

It works with `import` and with `require`, and brings its own TypeScript types. The type of what a function
takes and gives is exported with it, such as `ContractReport`, `Fixtures`, `MockFetch` and `FakeClock`.

## runConnectorContract

```javascript
const report = await runConnectorContract({ connector, fixtures });
const failed = report.filter((result) => !result.passed);
```

Make the connector with options that turn on every way to sign in that it has. The suite checks the connector's own data
first, such as its name and its versions. Then it opens a
connection for each fixture and makes the call the way an application would. It checks what comes back, the request that
was sent, retries, token refresh, the allowed hosts, and that no vendor name or message reaches the application.

Each entry of the report names its check, and the version and object when it has them. A check without a fault gives one
passing entry. It needs fixtures for every operation and field the connector lists: a missing one is a failed check. The same holds for every way to sign in.
Every check is described in
[the connector contract](../.agents/connector-contract.md), sections 8 and 9.

## loadFixtures

```javascript
const fixtures = await loadFixtures('/path/to/my-connector/test/fixtures');
```

It reads this layout, where `<version>` is a version of the connector:

| File                              | What it holds                                                               |
| --------------------------------- | --------------------------------------------------------------------------- |
| `<version>/<object>/<case>.json`  | One call: its input, the responses, and the expected outcome.               |
| `<version>/fields/<object>.json`  | The object's field definitions.                                             |
| `<version>/settings.json`         | The settings of the CRM account.                                            |
| `<version>/capabilities.json`     | What the connection supports after the connector narrows it.                |
| `<version>/sign-in/<method>.json` | One way to sign in: the values, what the CRM sends back, and the responses. |

One call, `v1/organization/not-found.json`:

```json
{
  "source": "https://example.com/docs/organizations",
  "operation": "get",
  "input": { "id": "41" },
  "request": { "method": "GET", "url": "https://api.example.com/organizations/41" },
  "responses": [{ "status": 404, "body": { "error": "missing" } }],
  "expect": { "ok": false, "code": "not_found", "retryable": false }
}
```

It throws one `UsageError` that lists every file that is outside the layout, is not JSON, or does not fit its schema.

## mockFetch and json

```javascript
const network = mockFetch(() => json(200, { id: '41' }));
const response = await network.fetch('https://api.example.com/deals/41');
await response.json(); // { id: '41' }
network.sent[0].url.pathname; // '/deals/41'
network.sent[0].method; // 'GET'
```

The function you pass gets each request and its number, counted from 0. It returns a `Response`, an `Error` for a
request that fails, or `'never'` for one that is answered only when it is aborted. Put `network.fetch` in place of the
global `fetch` to test an application that uses gimble.

## fakeClock

```javascript
const clock = fakeClock();
const waiting = clock.sleep(5000).then(() => 'awake');
await clock.whenSleeping(5000);
clock.advance(5000);
await waiting; // 'awake'
```

It starts at 2026-01-01T00:00:00Z. `whenSleeping` resolves when something sleeps for exactly that many milliseconds, so
a test never guesses when to move the time.

## generate

```javascript
const { create, update } = generate({
  objectType: 'organization',
  capabilities: capabilities.objects.organization,
  fields,
  seed: 1,
  now: Date.now(),
  tag: 'my-test',
});
```

`create` is the input of a new record and `update` is a change to it. They hold values only for fields the connection
can write. The same input always gives the same values. Every email address, phone number and web site is from a range
kept for examples. With `profile: 'hard'` the values have quotes, accents and the largest numbers a field takes.

## storageChecks

```javascript
import { storageChecks } from '@gimble/core/testkit';

test.each(storageChecks)('$name', ({ run }) => run(() => new MyStorage({ url })));
```

The function makes your storage, not started, on a real database that is there for tests. A check may call it twice, as
two processes would, and starts and stops what it gets. Each check has a `name` and a `run`, which rejects with what is
wrong.

## transportChecks

For a package that adds the sign-in routes to a web framework:

```javascript
import { transportChecks } from '@gimble/core/testkit';

const start = async ({ publicUrl, subpath, userId }) => {
  const app = fastify();
  const transport = new MyTransport({
    app,
    publicUrl,
    subpath,
    userId: (request) => userId(request.headers['x-user']),
  });
  return { transport, listen: () => app.listen({ port: 0 }), close: () => app.close() };
};

test.each(transportChecks)('$name', ({ run }) => run(start));
```

`start` makes an application with your transport, and starts neither: the check does that. The user is whoever `userId`
gives for the header `x-user`. The checks send real requests to this computer. They cover what a framework can get wrong:
the addresses behind a proxy, the values a CRM sends back, where the browser is sent, the user, errors, and requests
after `stop`.
