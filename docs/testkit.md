# @gimble/server/testkit

`@gimble/server/testkit` tests a gimble connector against the connector contract, without sending a request or waiting.

It is for people who write a connector: the package that lets [gimble](https://www.npmjs.com/package/@gimble/server) talk to
one CRM. An application that uses gimble does not need it.

- **One suite for every connector:** the same checks run on each connector and on each version of it.
- **No network:** the CRM's responses come from fixture files.
- **No waiting:** retries and rate limits run on a mock clock.
- **Any test framework:** the suite returns a report, and your test asserts on it.

It is part of the `@gimble/server` package, so there is nothing more to install. An application that does not import it does not
load it.

## Quick start

This is the whole contract test of a connector, here with vitest:

```javascript
import { fileURLToPath } from 'node:url';
import { contractChecks, loadFixtures, runConnectorContract } from '@gimble/server/testkit';
import { expect, test } from 'vitest';
import { myCrm } from '../src/index.js';

const fixtures = await loadFixtures(fileURLToPath(new URL('./fixtures', import.meta.url)));
const options = { clientId: 'client-1', clientSecret: 'secret-1' };
const report = await runConnectorContract({ connector: myCrm, options, fixtures });

test.each(contractChecks)('the connector passes the %s check', (check) => {
  expect(report.filter((result) => result.check === check && !result.passed)).toEqual([]);
});
```

A failed check says what is wrong: `{ check: 'grants', passed: false, message: 'The grant type api_key needs
auth.verifyApiKey.' }`.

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

## Usage

It works with `import` and with `require`, and brings its own TypeScript types. The type of what a function
takes and gives is exported with it, such as `ContractReport`, `Fixtures`, `MockFetch` and `FakeClock`.

## runConnectorContract

```javascript
const report = await runConnectorContract({ connector: myCrm, options, fixtures });
const failed = report.filter((result) => !result.passed);
```

It checks the connector's own data first, such as a sign-in type without the functions it needs. Then it opens a
connection for each fixture and makes the call the way an application would. It checks what comes back, the request that
was sent, retries, token refresh, the allowed hosts, and that no vendor name or message reaches the application.

Each entry of the report names its check, and the version and object when it has them. A check without a fault gives one
passing entry. It needs fixtures for every operation and field the connector lists: a missing one is a failed check.
Every check is described in
[the connector contract](../.agents/connector-contract.md), sections 8 and 9.

## loadFixtures

```javascript
const fixtures = await loadFixtures('/path/to/my-connector/test/fixtures');
```

It reads this layout, where `<version>` is a version of the connector:

| File                             | What it holds                                                  |
| -------------------------------- | -------------------------------------------------------------- |
| `<version>/<object>/<case>.json` | One call: its input, the responses, and the expected outcome.  |
| `<version>/fields/<object>.json` | The object's field definitions.                                |
| `<version>/settings.json`        | The settings of the CRM account.                               |
| `<version>/capabilities.json`    | What the connection supports after the connector narrows it.   |
| `<version>/setup.json`           | The sign-in.                                                   |
| `<version>/changes.json`         | Starting and stopping a watch, and the requests the CRM sends. |

One call, `v1/company/not-found.json`:

```json
{
  "source": "https://example.com/docs/companies",
  "operation": "get",
  "input": { "id": "41" },
  "request": { "method": "GET", "url": "https://api.example.com/companies/41" },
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
request that fails, or `'never'` for one that is answered only when it is aborted. Pass `network.fetch` as the `fetch` of
`connect`.

## fakeClock

```javascript
const clock = fakeClock();
const waiting = clock.sleep(5000).then(() => 'awake');
await clock.whenSleeping(5000);
clock.advance(5000);
await waiting; // 'awake'
```

It starts at 2026-01-01T00:00:00Z. `whenSleeping` resolves when something sleeps for exactly that many milliseconds, so
a test never guesses when to move the time. Pass it as the `clock` of `connect`.

## generate

```javascript
const { create, update } = generate({
  objectType: 'company',
  capabilities: capabilities.objects.company,
  fields,
  seed: 1,
  now: Date.now(),
  tag: 'my-test',
});
```

`create` is the input of a new record and `update` is a change to it. They hold values only for fields the connection
can write. The same input always gives the same values. Every email address, phone number and web site is from a range
kept for examples. With `profile: 'hard'` the values have quotes, accents and the largest numbers a field takes.
