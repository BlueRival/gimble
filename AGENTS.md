# Gimble

Gimble is an open-source TypeScript library that puts one interface in front of many CRM systems. A host
application makes one core from a storage, a transport and the connectors it uses, links any number of its customers' CRM
accounts (each through the CRM that customer uses), and then reads and writes users, organizations, contacts, leads, deals, pipelines, tasks, notes, calls
and meetings, including each customer's custom fields, through one set of types, whichever CRM is behind each link.

- `@gimble/core` holds everything that is the same for every CRM. The package `gimble` holds no code: it passes on what
  `@gimble/core` exports, at the same version.
- Each connector package (`@gimble/salesforce`, `@gimble/hubspot`, ...) is the only code that knows one
  vendor's API. It translates between that vendor's language and the unified model. Each is in a repository of its own,
  listed in `.agents/connectors.md`. This repository holds the contract they implement and the testkit that checks them.
- Each transport package (one for each web framework) and each storage package (one for each database) is in a repository
  of its own too. The testkit checks them as well.
- The packages ship ESM, CommonJS and type declarations, so TypeScript and plain JavaScript (`import` or
  `require`) projects use the same package.

The full specification is in `.agents/`. This file holds the rules that apply to every change, and the manifest
of which spec file to read for which work.

## Status

The scaffold (M0), the unified model (M1), the custom field checks (M2), the core runtime (M3) and the testkit with
its fake connector (M4) are done. The connectors (M5 to M10) are released from their own repositories; what each still
needs is in the issues and in `.agents/decisions.md` of its repository. Work follows `.agents/roadmap.md` milestone by
milestone, in order, except that a connector milestone may start while the one before it waits for a sandbox.

## Manifest: read before acting

| Read                            | When                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `.agents/architecture.md`       | Before any work on `@gimble/core`, and before deciding where any piece of logic lives.                        |
| `.agents/unified-model.md`      | Before writing or changing a unified schema, a type, a mapping to or from a vendor, or custom field handling. |
| `.agents/connector-contract.md` | Before writing or changing a connector, the connector interface, or the testkit.                              |
| `.agents/connectors.md`         | Before working on a connector: where each one is, and the decisions that hold for all of them.                |
| `.agents/build-and-test.md`     | Before changing packaging, build, lint, test setup, CI, dependencies, or the metrics.                         |
| `.agents/roadmap.md`            | Choosing the next piece of work, or deciding whether a milestone is done.                                     |
| `.agents/vendors/prior-art.md`  | Considering reuse of an existing open-source project or spec.                                                 |
| `.agents/procedures.md`         | Adding a feature, fixing a bug, adding or dropping a Node.js line, or releasing.                              |

## Rules for every change

### Design is settled here; questions come back

- The spec in `.agents/` is the design. Build what it says.
- Engineering choices inside the design (how a function is structured, how a test is made fast) are yours.
- A question the spec does not settle (a new public type, a new field in the unified model, a new error code, a
  change to a contract, wording a user of the library will read) is not answered in code. Stop, write the question
  down with a recommendation and the evidence, and bring it to the project owner.
- When code and spec disagree, the spec wins until the owner changes it. When the spec is wrong, say so; do not
  quietly code around it.

### Read the vendor's manual

- Never guess an API specific: endpoint, parameter, default, limit, format, status code, error shape, field.
- `.agents/vendor.md` in each connector's repository holds research notes with a source URL per fact. They are a starting point. Before coding a
  specific, open the vendor's official page named in the note and confirm it.
- A specific marked "NOT STATED IN DOCS" or listed as unsettled in the connector's
  `.agents/decisions.md` is settled by a real
  call to a sandbox, made by hand, never by assumption. The answer goes into the decisions, and into the mocked tests. Until then the feature that depends on it is not done, and the
  milestone report names it.
- Each mapping module names, in a comment at its top, the vendor pages it was written from.

### TypeScript

- `strict` plus `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noPropertyAccessFromIndexSignature`, `useUnknownInCatchVariables`.
- No `any`. No type assertions (`as`, `<T>x`, non-null `!`). No `@ts-ignore` or `@ts-expect-error` outside tests.
- `unknown` appears only at the trust boundary: the one core function that turns vendor bytes into a value and
  hands it to a zod schema, and catch variables. Lint enforces this with an allowlist.
- zod schemas are the single source of truth. Every public data type is `z.infer` of a schema, or `z.input` where the
  caller passes it in. Never write a type by hand that a schema already describes.
- All data is `readonly`. Functions never modify their inputs; they return new values.
- No classes for data. Data is plain objects that survive JSON. Classes are allowed for stateful runtime parts
  (limiter, handles) when they make the code simpler.
- Exhaustive handling of every discriminated union, checked by the compiler (`satisfies never` in the default
  branch).
- No recursion of any kind: not direct, not mutual, not bounded. Use loops or an explicit stack. Recursive type
  aliases are also avoided; trees are represented as flat lists with depth and parent index.
- Expected outcomes (not found, rejected, rate limited, unsupported) are typed results, never throws. A throw
  means a programming error by the caller or a bug in Gimble.

### The client never knows which connector it has

The measure of success: for any correctly written client of the unified interface, the connector can be swapped at any
time, and the client works 100% with whatever part of the interface the new one supports, with no change to its code.

- Every connector implements the one contract in `.agents/connector-contract.md`, with no additions.
- Only the code that makes the core and the code of the sign-in name a connector. `connect` gives a `Crm`, whose type is the same for
  every connection.
- No vendor name, type, code, message, raw record, API version or rule reaches the client, and there is no way around
  the interface to the vendor's API. Vendor details for diagnosis go to the operator's log.
- What a connection supports is data the client reads (`capabilities()`). What is listed works; anything else returns
  `unsupported`.
- Several versions of a vendor's API can be live at once. They are adapters inside the connector, chosen per connection.
- The testkit's generic client runs unchanged against every connector and version. One that fails it does not ship.

### One core, made by the application

- `createCore` is the one way in. It takes objects that the application made: one storage, one transport and any number
  of connectors. It never makes one, and only needs that each has the interface of its contract.
- Nothing is kept at module level and no environment variable is read. State lives in the core that the application made,
  and what has to outlast the process is in the storage.
- Core has no users, tenants, groups or permissions, and no list of connections. The application keeps the ids.
- Exported functions are named for what they do (`createCore`, `connect`), never for the library. A connector, transport
  or storage package exports a class under the name of what it connects to (`HubSpot`, `ExpressTransport`,
  `PostgresStorage`), and the application makes the object with `new`.

### Boundaries

- Core never contains a vendor name, endpoint, field name, status code or quirk. If core needs to know about a
  vendor behavior, the connector contract gets a generic concept for it, decided in the spec first.
- Connectors never implement what core already does: retries, rate limiting, token refresh coordination,
  pagination loops, custom field value conversion, validation of unified output.
- Only a transport understands addresses and requests. Only core reads what a storage keeps. Connectors, transports and
  storages never know each other.
- A problem is never fixed by moving it across a boundary. Fix it on the side that owns it.

### Tests

- Test first: write the test, see it fail, make it pass, commit.
- Layers, lowest first: unit tests (one piece, mocks for what it talks to), then contract tests (verified pieces
  together, a few values that exercise every part of the contract), then the layer above.
- About ten tests per unit: first what has failed, then what is likely to fail. Never test what cannot fail or
  what another test covers.
- No test calls a vendor. Every call to a vendor in a test is mocked, in every repository of the project. Sandbox and
  developer accounts are used only to fill in gaps in a vendor's API documentation, with calls made by hand outside the
  repository.
- Tests are fast: no network, no real timers, no sleeps. The clock and the network are injected mocks. A slow test
  is a defect.
- Never rely on timing for order, in code or tests. One step waits for a signal that the step before it is done.
- A test that passes only sometimes is a bug. Find the cause; never rerun until green.

### Metrics

- `.github/metrics.json` records coverage, test run time, lint problems, known vulnerabilities and package size, measured
  by `npm run metrics`.
- Coverage has a floor of 90 percent of each kind: lines, branches, functions and statements. Above it, coverage may
  fall. The size has a ceiling. The number of tests is not a metric.
- A change may hold or improve every other metric. A change that makes one worse is reported (metric, before, after,
  why) and needs the owner's explicit approval before merge.

### Dependencies

- The dependency list is in `.agents/build-and-test.md`. A dependency that a requirement of the project needs is
  added in the change that needs it, as a row in that list. Any other addition, a replacement, and an upgrade across
  a major version need the owner's approval first.
- Everything installs into the repo (`node_modules`). Nothing is installed globally.

### Generic, public, safe

- The project's home page is `https://bluerival.com/oss/gimble`, and each connector's is
  `https://bluerival.com/oss/gimble/crms#<connector>`. The publisher named in LICENSE and package
  metadata is the only company named anywhere in the repo.
- This repo is public. Apart from the publisher, nothing in it names a company, a customer, an account id, a host,
  or a business decision. Examples use invented names.
- No secrets, tokens or real customer data in code, fixtures, logs or tests. Fixtures written from a sandbox call are
  scrubbed of tokens, ids that identify a real tenant, names, emails, addresses and amounts that came from a
  person.
- Nothing in this repo refers to a file that exists only on one person's machine.

### Code quality

- DRY within this repo: every fact has one place. Do not merge code that only looks alike; merge only the same
  fact. Never remove duplication by adding flags, modes or indirection.
- Low coupling, high cohesion, small modules. Side effects live at clear edges (HTTP, clock, the functions the
  application passes in).
- New code leaves the code it touches at least as clean as it found it.

### Writing

- All text (docs, comments, error messages, commit messages) is plain, direct English.
- ASCII characters only. No em dashes, no curly quotes.
- Error messages say what happened and what the caller can do, without blaming.

### Work

- Small commits, one per working step, each with passing tests.
- Work on a branch; changes reach `main` through a pull request with green checks.
- Every merge into `main` is released by the release workflow. Nobody publishes to npm or pushes a tag by hand.
- An AI agent directed by an owner or a release manager approves its own finished work and internal work with the label
  `release`, without asking anyone. It never approves, labels or merges a pull request from the public: that waits for an
  owner. `CONTRIBUTING.md`, "How a change is merged", has every role.
- Nobody merges past a required test that failed, was skipped or did not run. Only an owner approves an exception, case
  by case.
- npm names: `@gimble/core` for core and `@gimble/<name>` for every other package. All code and documentation uses
  these names. `gimble` is only a short name that points to `@gimble/core`.
- The npm organization `gimble` owns the `@gimble` scope.

## Commands

| Command                 | What it does                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run build`         | Builds the package: ESM, CommonJS and declarations.                                                                                                    |
| `npm test`              | Unit and contract tests. Fails when coverage is below 90 percent.                                                                                      |
| `npm run lint`          | oxlint and type check.                                                                                                                                 |
| `npm run check:package` | publint, Are The Types Wrong and the source map check, both packed packages installed into an empty project and loaded, then the `examples/` projects. |
| `npm run metrics`       | Runs the tests and records the metrics in `.github/metrics.json`.                                                                                      |
