# Architecture

## 1. Packages

One package, `@gimble/core`, at the root of this repository. It connects three kinds of packages, each in a repository of
its own: CRM connectors (`connectors.md`), transports (one for each web framework) and storages (one for each database).

| Package        | Folder     | Contents                                                                                                                                                                                    |
| -------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@gimble/core` | `src/`     | `createCore`, the three contracts, the unified model (schemas and types), the runtime (HTTP, limits, retries, pagination, token refresh) and custom fields. Runtime dependency: `zod` only. |
| `gimble`       | `pointer/` | No code. Passes on everything `@gimble/core` exports, at the same version. `scripts/make-pointer.mjs` makes its `package.json` from the root one.                                           |

Connectors, transports and storages depend on `@gimble/core` as a peer dependency, so a host has one copy of core and of
zod.

Every package with code is published in the `@gimble` npm scope, which the npm organization `gimble` owns. The unscoped
name `gimble` points to `@gimble/core`: both are released together, and `gimble` depends on that same version. So an
application that installs both, or a connector beside `gimble`, has one copy of core. `npm run check:packed` checks it.

`examples/` holds three tiny consumer projects (TypeScript, JavaScript ESM, JavaScript CommonJS) that import the
built packages. They are test fixtures for packaging, not documentation.

## 2. Layers inside core

Lower layers never import higher ones.

1. `model/`: zod schemas and inferred types of the unified model, primitives (ids, money, decimals, dates), the
   error model, the result type. No I/O. Pure.
2. `contract/`: the interfaces of a connector, a transport and a storage, and the request and response types connectors
   use. Types and schemas only.
3. `fields/`: pure functions for field definitions and custom field values: checking values against definitions,
   normalizing search keys (section 6). No I/O.
4. `runtime/`: one open connection. HTTP client, retry policy, limiter, clock, ids, logger, token refresh, the `Crm`,
   pagination, field definition cache. It knows nothing of storages and transports.
5. `core/`: `createCore`. Sign-in, encryption, stored connections, upkeep, start and stop. The only layer that uses all
   three contracts.
6. `index.ts`: the public API: `createCore`, the two error classes, and the exported types and schemas. `connector.ts` is
   the public API for the author of a connector.
7. `testkit/` and `testkit.ts`: mock fetch, fake clock, fixture loader, contract suite, the checks of transports and
   storages, and the test data generator, published as `@gimble/core/testkit` so that anyone can build and check a
   package. It imports `index.ts`, `connector.ts` and `assemble`, which is `createCore` with a clock and a network that
   a test chooses. Nothing else in core imports the testkit. Lint checks both.

## 3. The core

The rule everything in this section serves: for any correctly written client of the unified interface, the connector
behind a connection can be swapped and the client still works 100% with whatever the new one supports, with no
change to its code.

```ts
const core = createCore({
  encryptionKey: process.env.GIMBLE_KEY,
  storage: new PostgresStorage({ url: process.env.DATABASE_URL }),
  transport: new ExpressTransport({
    app,
    publicUrl: 'https://app.example.com/api/crm',
    subpath: null,
    userId: (request) => request.session.userId,
  }),
  connectors: [new HubSpot({ clientId, clientSecret }), new Freshsales()],
});
await core.start();
```

- The application makes the storage, the transport and the connectors, each with its own options, and passes in the
  objects. Core only needs that each has the interface of its contract. It never makes one and never sees its options.
- Importing a package does nothing, nothing is kept at module level, and no environment variable is read. Two cores in
  one process are independent.
- Core has no users, tenants, groups or permissions, and no list of connections. It gives an id for each connection.
  Which customer may use which id is the application's own data and its own check.
- `connectors` holds the vendor names. All other application code sees ids and a `Crm` (section 3.6), which looks the
  same for every CRM.

### 3.1 Who knows what

Core is the only part that knows the other three. They never know each other.

|                       | Core                                        | Transport                     | Storage                      | CRM connector                        |
| --------------------- | ------------------------------------------- | ----------------------------- | ---------------------------- | ------------------------------------ |
| Addresses, requests   | Passes addresses on as text                 | Builds, serves and reads them | Nothing                      | Gets the return address as text      |
| The user of a request | Compares the id with the one of the sign-in | Reads it from the request     | Nothing                      | Nothing                              |
| Credentials           | Encrypts them and keeps them valid          | Nothing                       | Keeps them, cannot read them | Gets them from the CRM and uses them |
| The API of the CRM    | Nothing                                     | Nothing                       | Nothing                      | Everything                           |

A problem that one part has is solved in that part.

### 3.2 The interface

```ts
interface CoreInput {
  readonly encryptionKey: string; // 32 random bytes as base64
  readonly storage: Storage; // section 9.1
  readonly transport: Transport; // section 9.2
  readonly connectors: readonly CrmConnector[]; // connector-contract.md
  readonly logger?: Logger; // section 8
}

interface Core {
  start(): Promise<void>;
  stop(): Promise<void>;
  connectors(): readonly ConnectorInfo[];
  connector(name: string): ConnectorHandle; // throws UsageError for a name that was not passed in
}

interface ConnectorInfo {
  readonly name: string;
  readonly displayName: string;
  readonly auth: readonly AuthOption[];
}
interface AuthOption {
  readonly method: 'oauth' | 'clientCredentials' | 'key' | 'certificate';
  readonly flow: boolean; // whether a person must go through a sign-in in the browser after create
  readonly fields: readonly InputField[]; // what to ask a person for before create
}

interface ConnectorHandle {
  readonly name: string;
  readonly auth: {
    readonly oauth: FlowAuth;
    readonly clientCredentials: DirectAuth;
    readonly key: DirectAuth;
    readonly certificate: DirectAuth;
    status(id: string): Promise<'pending' | 'ready' | 'failed'>;
    delete(id: string): Promise<void>;
  };
  connect(id: string): Promise<Crm>;
}
interface FlowAuth {
  create(input: {
    userId: string | number;
    successUrl: string;
    failureUrl: string;
    replace?: string;
    values?: Readonly<Record<string, string>>;
  }): Promise<{ id: string; url: string }>;
}
interface DirectAuth {
  create(values: Readonly<Record<string, string>>): Promise<Stored>;
  update(id: string, values: Readonly<Record<string, string>>): Promise<Stored>;
}
type Stored =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly error: 'rejected' | 'unavailable'; readonly issues: readonly Issue[] };
```

- `createCore` throws `UsageError` for a key that is not 32 bytes, for a connector whose profile or default version is
  not valid, and for two connectors with one name. It does nothing else until `start`.
- `connectors()` lists, for each connector, the ways to sign in that the CRM has and that the options of the connector
  allow. A connector without a client id and secret does not list `oauth`.
- All four methods are always on a handle, so code that uses them compiles for every connector. One that
  `connectors()` does not list throws `UsageError`.
- Every id is a UUID v7. It belongs to one connector: every other one says that it does not have it.

### 3.3 Start and stop

- `start` starts the storage, then the transport, then the upkeep (section 10). When one of them fails, `start` throws
  its error and the core is stopped again.
- `stop` makes every call on every open `Crm` return `aborted`, stops the transport, ends the upkeep, waits until
  everything under way is stored, and then stops the storage. A token refresh that was sent is finished and stored
  first, because ending it could lose the only valid token.
- A stopped core can be started again. Before `start` and after `stop`, every method of a handle throws `UsageError`.
- The upkeep never keeps a process alive.

### 3.4 Sign-in

Three methods take values and need no browser: `clientCredentials`, `key` and `certificate`. `create` checks the values
with the CRM and stores the credentials under a new id. `update` does the same and puts them in place of those of an
id. `rejected` means that the values are wrong or the CRM refuses them; the issues name the fields, and an issue that is
about no single field has an empty path. `unavailable` means that the CRM could not check them now. Nothing is stored
unless the answer is `ok`.

`oauth` goes through the browser:

1. The application calls `create` with the id of its user and two addresses of its own, and gets an id and a `url`. The
   application keeps the id and sends the browser to `url`, which the transport serves.
2. The browser comes to the transport. The transport reads which user sends the request, and core compares that user with
   the one of `create`. They match: the browser goes on to the sign-in page of the CRM.
3. The CRM sends the browser back to the transport. Core compares the user again, checks `state`, and exchanges the code
   for credentials.
4. The browser goes to `successUrl` with the query parameter `connectionId`, or to `failureUrl` with `connectionId` and
   `error`.

| `error`         | Meaning                                                        |
| --------------- | -------------------------------------------------------------- |
| `user_mismatch` | The browser belongs to another user, or nobody is signed in.   |
| `denied`        | The person refused at the CRM.                                 |
| `expired`       | More than 30 minutes went by after `create`.                   |
| `failed`        | Anything else. The log has the reason, with what the CRM said. |

- Each of the four cancels the sign-in. The application starts another one with `create`.
- A user id is a text that is not empty or a number that is not 0. It is compared with its type: `1` is not `"1"`.
- A `create` with wrong `values` throws `UsageError`, whose `issues` name the fields.
- `state` is the id and 256 random bits. The verifier of PKCE is made by core. A code is used once: a second request
  with it is refused.
- A request for an id that has no sign-in under way, or with another `state`, is refused. The transport answers 404.
- `replace` signs in again for an id that is there. The credentials from before work until the new sign-in is finished,
  and stay when it fails. The new sign-in can be for another account of the CRM. A `Crm` that was opened before then
  returns `validation_failed` and says to open the connection again.

`status` is `pending` while a sign-in is under way and there are no credentials yet, `ready` when `connect` works, and
`failed` when it works only after another sign-in. A connection nobody signed in to is deleted a day after its sign-in
expired.

`delete` ends the sign-in at the CRM, when the CRM has a way to do that, and deletes the connection. When the CRM does
not answer, the connection is deleted anyway and the log says so. An id that is not there is not an error.

A connector may turn what a person signs in with into credentials that last longer (`connector-contract.md` section 3).
Neither core nor the application can see that.

### 3.5 Stored connections and token refresh

Core stores one record for each connection. The secret part is encrypted with AES-256-GCM and bound to the id and the
connector, so a value that is copied to another record does not open. It holds the credentials, the account, and a
sign-in under way. Beside it are the version of the connector and the time when the upkeep must look at the record.

Some vendors rotate refresh tokens: the old one dies when a new one is issued. Two processes that refresh one connection
at the same time, or a new token that is not stored, can lose the connection for good. So a process first claims the
record (section 9.1), which only one process can do at a time, and lets go of it when it stores the new token. A claim ends
after 60 seconds when its process stopped. Core does this for every OAuth grant, rotating or not.

Per call that needs an access token:

1. If the access token in memory is valid for 120 seconds or more, use it.
2. At most one refresh per `Crm` runs at a time. Other callers wait for it.
3. Claim the record and compare what is stored with what is in memory. After another sign-in to the same account, the
   stored one wins. Otherwise the one with the higher `revision` wins.
4. If the winner's access token is valid and is not the one the CRM just refused, use it. Another process refreshed it.
5. Otherwise call the connector's `refresh`, and store the result with `revision` plus one.
6. Use the new access token only after it is stored.

When something fails:

- The CRM says that the grant is no longer valid, or refuses a key: the call throws `CredentialsError`, the connection
  becomes `failed`, and so does every later call and every `connect`, in every process, until somebody signs in again.
- A failure that can pass returns a retryable error.
- The new token cannot be stored: the call returns `unavailable`, retryable. The `Crm` keeps the new credentials, and
  the next call stores them before it sends anything.

A refresh answer without a new refresh token keeps the old one (RFC 6749 section 6). An access token without an expiry
time is refreshed only after the CRM refuses it. A refresh has 20 seconds, so a claim always lasts longer than one.

### 3.6 The client

A `Crm` is one connection, opened: how the code of an application reads and writes the records of one customer's CRM
account. It knows nothing of sign-in and storage. The type is the same for every connection, and nothing on it tells
which connector is behind it.

```ts
const crm = await core.connector(name).connect(id);
const page = await crm.contacts.list({ modifiedSince, pageSize: 100 });
for await (const deal of crm.deals.all({ modifiedSince })) {
  if (!deal.ok) return deal; /* ... */
}
const found = await crm.contacts.search({ field: 'email', value: 'pat@example.com' });
const created = await crm.deals.create({ name, amount: { amount: '5000', currency: 'USD' }, customFields });
const fields = await crm.fields.list('deal'); // standard and custom field definitions
const caps = await crm.capabilities();
```

```ts
// What a caller may pass: plain strings and objects. Core validates them at run time.
type In<S extends z.ZodType> = z.input<S>;

interface ObjectApi<R, C, U> {
  list(query?: In<typeof ListQuery>): Promise<Result<Page<R>>>;
  all(query?: Omit<In<typeof ListQuery>, 'cursor'>): AsyncIterable<Result<R>>; // ends after the first error
  get(id: string, options?: Pick<In<typeof ListQuery>, 'fields'>): Promise<Result<R>>;
  create(input: C): Promise<Result<R>>;
  update(id: string, changes: U, options?: In<typeof UpdateOptions>): Promise<Result<R>>;
  delete(id: string, options?: In<typeof DeleteOptions>): Promise<Result<void>>;
  search(query: In<typeof SearchQuery>): Promise<Result<Page<R>>>;
  listDeleted(query: { since: string; cursor?: string }): Promise<Result<Page<DeletedRecord>>>;
}
interface LeadApi extends ObjectApi<Lead, In<typeof LeadCreate>, In<typeof LeadUpdate>> {
  convert(id: string, input: In<typeof LeadConvert>): Promise<Result<LeadConvertResult>>;
}

interface Crm {
  readonly users: ObjectApi<User, never, never>;
  readonly organizations: ObjectApi<Organization, In<typeof OrganizationCreate>, In<typeof OrganizationUpdate>>;
  readonly contacts: ObjectApi<Contact, In<typeof ContactCreate>, In<typeof ContactUpdate>>;
  readonly leads: LeadApi; // ObjectApi plus convert
  readonly deals: ObjectApi<Deal, In<typeof DealCreate>, In<typeof DealUpdate>>;
  readonly pipelines: ObjectApi<Pipeline, never, never>;
  readonly tasks: ObjectApi<Task, In<typeof TaskCreate>, In<typeof TaskUpdate>>;
  readonly calls: ObjectApi<Call, In<typeof CallCreate>, In<typeof CallUpdate>>;
  readonly meetings: ObjectApi<Meeting, In<typeof MeetingCreate>, In<typeof MeetingUpdate>>;
  readonly notes: ObjectApi<Note, In<typeof NoteCreate>, In<typeof NoteUpdate>>;
  readonly emails: ObjectApi<LoggedEmail, In<typeof LoggedEmailCreate>, In<typeof LoggedEmailUpdate>>;
  readonly fields: {
    list(objectType: ObjectType): Promise<Result<readonly FieldDefinition[]>>;
  };
  capabilities(): Promise<Result<Capabilities>>;
}
```

- All of these are always present.
- `connect` sends nothing. It throws `UsageError` for an id that the connector does not have and for a sign-in that is
  not finished, and `CredentialsError` when somebody must sign in again.
- Every method throws `CredentialsError` when the CRM no longer accepts the credentials. It is the one expected outcome
  that is thrown, because no call can go on after it. It has the `connectionId` and the `reference` in the log.
- Every object type has the same operation set: `list`, `all` (async iterator over every page), `get`, `create`,
  `update`, `delete`, `search`, `listDeleted`. Leads also have `convert`. Every method always exists. One the
  connector does not support returns `unsupported` before anything is sent.
- `capabilities()` says beforehand, in data, which operations and which fields work on this connection. What it lists
  works. What it does not list returns `unsupported`, never a silent no-op: a write that names a field the connection
  cannot write returns `unsupported` with that field in `issues`.
- There is no way to call the vendor's API directly and no raw vendor record. When the interface lacks something, it
  is added in generic terms (spec change) or reported as unsupported.
- Branded types (`RemoteId`, `Decimal`, `Instant`) appear only in what the library returns. A caller passes plain
  strings, so ids and dates read from the application's own database need no conversion.
- Every call validates its input with the unified write schema before anything goes out, so plain JavaScript callers
  get the same protection as TypeScript callers. Invalid input returns `validation_failed` with paths.
- Every value a connector returns is validated against the unified read schema before the client sees it. A failure
  returns `response_invalid`; the connector, object and path go to the operator's log at error level. A record that was
  written but cannot be checked afterwards also returns `response_invalid`, never a retryable error, because the write
  was done and repeating it could do it twice.
- A `Crm` can stay open and be shared by many calls. It holds no connection and needs no closing: `core.stop` ends all.

### 3.7 Connector versions

A vendor can have several API versions live at once. A connector ships one adapter per supported version, and each
adapter maps to the same unified model. A version is a named, tested set: one adapter may use different vendor API
versions for different objects.

- A new connection gets the connector's default version, which an option of the connector can set. Its name is stored with
  the connection and decides every later call.
- Record ids, field keys and the meaning of values are the same in every version of one connector. Where the vendor
  changes them, the connector translates.
- A cursor carries the version that made it, and is finished by that version even after the connection moves.
- A connection whose version the connector no longer has uses the default version.

## 4. HTTP, retries, limits

### 4.1 Who does what

- The connector builds each vendor request (method, URL, headers, body) and interprets each vendor response: it
  supplies a `classify(response)` function that returns ok, retryable (with a delay if the vendor gave one), or a
  unified error. The vendor's language stays in the connector.
- Core sends the request: adds the bearer token, applies the limiter, the timeout and the abort signal, retries
  what `classify` marks retryable under core's policy, logs each request, and turns network failures into
  `unavailable` or `timeout`.

### 4.2 Retry policy (core)

- Up to 4 attempts. Delay: exponential from 500 ms, capped at 30 s, full jitter (random source injected).
- A vendor delay (`Retry-After` or equivalent) wins over the computed delay. If it is longer than 120 s, core does not
  sleep; it returns `rate_limited` or `quota_exhausted` with `retryAfterMs`, and the host decides.
- Requests are retried only when the connector marks them safe: reads always; writes only when the connector sent
  an idempotency key the vendor honors. One case needs no mark: a request that `classify` calls `rate_limited` was
  refused before it did anything, so every request is retried then, a create too.
- A response that `classify` calls `auth_required`, on a request with an OAuth grant, triggers one forced refresh of the
  grant and one retry of the request, through the coordination in 3.5. When the new token is refused too, or the
  connection has a key, the connection has `failed` (section 3.5).
- A request and its retries have one `reference`. The log gets one `call_failed` for them, when they have failed.
- A network failure or a timeout is retried under the same rules, because the vendor may have done the write.
- Each attempt has its own timeout, which includes the wait for the limiter: the one of the request, else the
  `timeoutMs` of the connector, else 30 s.
- The limits apply to requests with the grant. Sign-in and refresh requests do not wait for the limiter.

### 4.3 Limiter

- Connectors declare limit rules in `limits`: `{ scope: 'tenant' | 'grant' | 'app', kind: 'rate', limit,
windowMs }` or `{ scope, kind: 'concurrency', limit }`. Daily quotas are declared for documentation and are not
  enforced by waiting; the vendor's quota response maps to `quota_exhausted`.
- The limiter is in memory: a sliding window per rate rule and a semaphore per concurrency rule, keyed by connector, scope
  and scope id (the tenant, or the grant's `authorizationId`). A core has one for everything it sends, so all open
  connections to one account stay within its limits together. A rule with `operations` applies only to requests with
  one of those operation names, in addition to the rules without `operations`. A rule with `credentialKinds` applies
  only to connections whose credentials are of one of those kinds.
- Each process counts for itself. When several processes together pass a limit, the CRM answers that the limit is
  reached, and the retry policy waits as the CRM asks.
- A connector whose vendor sets limits by plan or edition takes them as the option `limits`, in place of its own.
- Where a vendor reports remaining quota in response headers, the connector's `classify` passes it on and core logs it.
- A request waiting for the limiter respects its abort signal and its timeout.

### 4.4 Clock, ids, randomness

The clock (`now`, `sleep(ms, signal)`), the id source and the random source are injected. Tests use the fake clock
from the testkit and never wait in real time.

## 5. Pagination and sync

- A connector's `list` returns `{ items, nextCursor? }`. The cursor is an opaque string the connector encodes (page
  number, offset, vendor token).
- Core's `all()` loops until there is no cursor. A cursor that repeats, or more pages than `maxPages` (default
  10,000), ends the loop with error `internal`, so a vendor bug cannot loop forever.
- `modifiedSince` contract: the result includes every record changed at or after that instant, and may include
  older ones. A connector widens the filter to the vendor's precision (for example a whole day) rather than miss
  records. Hosts upsert by id.
- Each object's capability says whether modified-since is `reliable`, `best_effort` (vendor documents cases that do
  not update the timestamp), or `none`.
- `listDeleted({ since })` returns `{ id, deletedAt? }` records where the vendor exposes deletions. Where it does not,
  the capability is absent and hosts reconcile with a full list. A `since` further back than `deletedWindowDays` returns
  `unsupported` with `since` in the issues, never a part of what was asked for.
- Merges are deletions too: when a vendor merges two records, the losing id is reported by `listDeleted` with
  `mergedInto` set where the vendor exposes it.

### 5.1 Search

- `search({ field, value })` finds records by exact match on one indexed field. Version 1 supports `email`,
  `phone` and `name` on contacts and leads, `domain` and `name` on organizations, and `name` on deals. Each object's capability
  lists the fields its connector supports.
- Vendors match differently (case, phone formats, eventual consistency of search indexes). The connector filters
  the vendor's result to exact matches by core's rules before returning it: emails compare case-insensitively,
  phones compare by digits only, domains compare without `www.` and case-insensitively, names compare exactly after
  trimming.
- A search value with nothing left to compare after that (a phone with no digits, only spaces) returns
  `validation_failed` before any vendor call. It would otherwise match every record whose value is empty.
- Search results may lag behind writes on vendors whose search index is eventually consistent. The capability marks
  those `eventual`, and the docs tell hosts not to search for a record they just created.
- Free-text and multi-field queries are not in version 1.

## 6. Fields and custom fields

Every CRM lets its customers add fields, and most customers rely on them. Custom fields are part of version 1, not
an extension.

### 6.1 Field definitions

- `crm.fields.list(objectType)` returns `FieldDefinition`s (schema in `unified-model.md` section 7) for the
  standard and custom fields of that object in that tenant: key, label, type, whether it is custom, required,
  read-only, and the options of enum fields.
- `key` is an opaque, stable string the connector assigns (usually the vendor's own API name for the field). It never
  changes when an admin renames the label or when the connection moves to another connector version. Clients find keys
  through `crm.fields.list` and store them; they never write one into code or read meaning from it.
- Core caches definitions per object type for 10 minutes, in memory, inside the `Crm`. A write that the vendor rejects because of an unknown
  field drops the entry, so the next call sees the admin's change.
- A record or a write can fail the checks of section 6.2 only because the cached definitions are older than an admin's
  change, such as a new field or option. When a check against cached definitions fails, core loads the definitions
  again once and repeats the check before it reports anything.

### 6.2 Values

- Each unified record has `customFields: Readonly<Record<string, CustomFieldValue>>`, keyed by field key.
  `CustomFieldValue` is a discriminated union by field type (text, number, boolean, date, datetime, enum,
  multi_enum, money, reference, and others in the schema).
- The connector converts each vendor value to the unified value for its type (for example a vendor's
  semicolon-joined multi-select string becomes a list of option keys). Core's pure functions in `fields/` then check
  every value against its definition before the host sees it.
- Standard vendor fields that the unified model has no slot for also come through `customFields`, with
  `custom: false` in their definition. A field whose type the model cannot express has type `unsupported` in its
  definition and no value in records, so a client can see that it exists and is not available.
- On write, core checks the host's `customFields` against the definitions before any vendor call: an unknown key, a
  read-only field, a value of the wrong type, an enum option that does not exist, or a value past the definition's
  `maxLength` or `decimals` returns `validation_failed` with the field key in the path.
- `list` and `get` accept `fields?: readonly string[]` to request only some custom fields, for vendors where asking
  for every field is slow or limited. Without it, every field is returned. Core drops the custom fields a connector
  returns that were not asked for, so the result is the same for every connector. A key that no definition has returns
  `validation_failed`.

## 7. Errors

Expected outcomes return `Result<T>`:

```ts
type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: CrmError };
```

`CrmError` and its codes are in `unified-model.md` section 9. An error says what happened in Gimble's terms only. It
carries a `reference`, and the vendor's side of the story goes to the operator under the same reference (section 8).

Throws are reserved for:

- `UsageError`: the caller broke a rule, for example with options that are not valid or an id that is not there. `issues`
  names the parts when there are several.
- `CredentialsError`: the CRM no longer accepts the credentials of a connection (section 3.6).
- An error of the storage, from the methods of a handle. Only the application can say what it means.
- Bugs. Core catches nothing it cannot classify.

## 8. Logging

The logger is the one channel to the operator: `debug`, `info`, `warn`, `error`, each `(event: string, fields:
Readonly<Record<string, string | number | boolean>>)`. Events are stable snake_case names. Without a logger nothing is
written.

- `request_done` for every request: the connector, connection, operation, status, attempt and duration. `status` is
  absent when no response arrived.
- `call_failed` for every error a call returns: `reference`, `connector`, `version`, `connectionId`, `operation`,
  `errorCode`, `vendorStatus`, `vendorCode` and `vendorMessage`. `internal` and `response_invalid` are errors, what the
  application can cause is `debug`, and the rest are warnings.
- `quota_told` when a CRM says how much of a quota is left.
- `upkeep_failed`, `connection_not_saved`, `connection_not_ended`, `revoke_failed` and `output_invalid` when that
  happens.
- A `vendorMessage` can hold customer data, because CRMs repeat it in messages. The log never has a token, a key or a
  secret. It is for operators. The docs tell applications not to feed it back into client code.

## 9. Storages and transports

A package for a database or a web framework exports a class. The application makes the object with the options of that
class, and only that class knows them.

### 9.1 Storage

```ts
interface Storage {
  start(): Promise<void>; // connects, and makes the tables it needs
  stop(): Promise<void>;
  credentials(): CredentialStore;
}
interface Credential {
  readonly id: string; // UUID v7
  readonly type: string; // the name of the connector
  readonly secret: string; // encrypted by core
  readonly options: JsonObject; // not secret, such as the version
  readonly dueAt: string | null; // when core must look at it next
  readonly version: number; // 1 when new, one more after each claim and each update
}
interface CredentialStore {
  create(record: Omit<Credential, 'version'>): Promise<void>; // an id that is there already is an error
  get(id: string): Promise<Credential | undefined>;
  update(
    id: string,
    version: number,
    changes: Partial<Pick<Credential, 'secret' | 'options' | 'dueAt'>>,
  ): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  claim(id: string, hold: { now: string; holdUntil: string }): Promise<Credential | undefined>;
  claimDue(query: { now: string; holdUntil: string; limit: number }): Promise<readonly Credential[]>;
}
```

- A storage keeps records and gives each one to a single process at a time. It cannot read the secret part and knows
  nothing of what the rest means.
- A claimed record is held until the update that follows or until `holdUntil`. The storage keeps that moment beside the
  record and never gives it out. `claim` and `claimDue` take only records that nobody holds.
- `update` changes a record only when its version is still the given one, so a process whose claim ran out cannot
  overwrite what another one stored.
- `claimDue` is the only search. It takes the records that are due, the ones that are due longest first, and two calls
  at the same time never get the same one.
- `start` may run in any number of processes at once.
- `credentials()` is the only collection now. What core stores later gets a collection of its own beside it.
- `storageChecks` of the testkit has one check for each rule. A package passes a function that makes its storage, with an
  empty database.

### 9.2 Transport

```ts
interface Transport {
  start(): Promise<void>; // adds the routes
  stop(): Promise<void>;
  signInUrl(connector: string, id: string): string;
  returnUrl(connector: string): string;
  onSignInStarted(
    handler: (arrival: { connector: string; id: string; userId: UserId | undefined }) => Promise<Next>,
  ): void;
  onSignInReturned(
    handler: (arrival: {
      connector: string;
      userId: UserId | undefined;
      values: Readonly<Record<string, string>>;
    }) => Promise<Next>,
  ): void;
}
type Next = { readonly url: string; readonly add: Readonly<Record<string, string>> } | { readonly refused: true };

interface TransportOptions<App, Request> {
  readonly app: App;
  readonly publicUrl: string;
  readonly subpath?: string | null;
  readonly userId: (request: Request) => UserId | undefined | Promise<UserId | undefined>;
}
```

- A transport is the only part that understands addresses. It builds them, adds the routes to the application, reads
  the requests, and adds the values of `add` to an address as query parameters. Core passes addresses on as text.
- Core registers one function for each of the two events. A second function is an error.
- `publicUrl` is the address a browser uses. `subpath` is the path under which the requests reach the application, for a
  proxy that changes the path. `null`, the default, means the path of `publicUrl`.
- `app` can be a part of the application that has its own middleware, such as a router whose requests already went
  through the session. `userId` reads the user from the request. It gives `undefined` when nobody is signed in.
- Only GET requests reach core. `refused` is answered with 404. An error of a handler or of `userId` goes to the web
  framework, which answers 500. A redirect says `cache-control: no-store`.
- After `stop`, no request reaches core.
- `transportChecks` of the testkit has one check for each rule. A package passes a function that starts an application
  with its transport.

## 10. Upkeep

From `start` to `stop`, core keeps the credentials of all connections valid. The application calls nothing.

- One round takes the records that are due. It refreshes the credentials of a connection that was not refreshed for 7
  days, because some CRMs end a sign-in that is not used for weeks, and deletes connections that nobody signed in to. A
  round takes at most 100, 5 at a time.
- A connection that cannot be refreshed now is tried again after a day. One that the CRM no longer accepts becomes
  `failed` and is not looked at again until somebody signs in. A connection of a connector that was not passed in stays as
  it is.
- Processes coordinate through the storage alone: `claimDue` never gives one record to two of them. So it does not matter
  whether one process runs or a million.
- The first round comes after a minute. After a round without work the wait doubles, up to an hour, and after a round with
  work it is a minute again. A random part of each wait, up to half, is left out. So a million idle processes ask the
  storage a few hundred times a second, and one process alone still looks at least once an hour.
- One record that fails holds up no other. It is in the log as `upkeep_failed`, and so is a round that failed because the
  storage did.

## 11. Not in version 1

- Changes that a CRM reports by itself (webhooks). Applications sync with `modifiedSince`.
