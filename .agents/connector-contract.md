# Connector contract

The only interface between `@gimble/core` and a connector. Core imports no connector; a connector imports only the
public exports of core (`@gimble/core` and `@gimble/core/connector`). Everything here lives in core's `contract/`
layer.

Every connector implements this one interface, with no additions. Core treats every connector the same way and never
asks which one it has. Vendor names, types, codes and versions stay inside the connector package; what leaves it is the
unified model, the features data below, and diagnostics for the operator. A connector knows nothing of storages and
transports.

## 1. Connector

Each connector package exports one class, under the vendor's name, and the type of its options. The application makes the
object and passes it to `createCore` (architecture 3).

```ts
// in @gimble/hubspot
export interface HubSpotOptions {
  readonly clientId?: string; // with clientSecret: people can sign in through the browser
  readonly clientSecret?: string;
  readonly scopes?: readonly string[]; // defaults to what the supported operations need
  readonly defaultVersion?: string; // for new connections; defaults to the connector's own
  readonly limits?: readonly LimitRule[]; // in place of the connector's own, for a plan with other limits
  readonly timeoutMs?: number; // how long one try of a request may take; 30 s when absent
}
export class HubSpot implements CrmConnector {
  constructor(options?: HubSpotOptions);
}
```

- The constructor checks the options with zod and throws `UsageError` when they are wrong. It sends nothing.
- The options are what the operator of the application sets once: the client id and secret of its app at the CRM, and
  settings. What differs per customer is a field of a sign-in method (section 3).
- App credentials stay in memory. They are never stored and never logged.

```ts
export interface CrmConnector extends ConnectorProfile {
  readonly auth: ConnectorAuth; // section 3
  readonly versions: Readonly<Record<string, ConnectorVersion>>; // one adapter per supported version, by name
  readonly defaultVersion: string; // a key of `versions`
}

// One adapter. Everything that can differ between the vendor's API versions is in here (architecture 3.7).
export interface ConnectorVersion {
  readonly features: ObjectFeatures; // section 2
  readonly objects: ObjectHandlers; // section 4
  readonly fields: FieldsHandler; // section 4
  // Narrows `features` for one connection whose plan, edition or permissions allow less. It can only remove.
  // Absent when every connection gets the same features. Cached with the field definitions.
  narrow?(ctx: CallContext, features: ObjectFeatures): Promise<Outcome<ObjectFeatures>>;
}
```

### 1.1 What connector functions return

```ts
export type Outcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ClassifiedError; readonly diagnostic?: VendorDiagnostic };

// The half the application sees. Core adds reference, connectionId and operation.
export type ClassifiedError = Omit<CrmError, 'reference' | 'connectionId' | 'operation'>
  & { readonly reference?: string };
// The half only the operator sees (architecture section 8).
export interface VendorDiagnostic { readonly code?: string; readonly message?: string }

// Builds a failed outcome. retryable is false unless `details` says otherwise.
export function fail(code: ErrorCode, message: string, details?: ...): Failure;
```

A connector never makes a `reference`. Core sets one on every error its HTTP client returns, when it reports the
vendor's side to the operator, so that a connector can return that error as it is and it is not reported twice. Core
gives every other error its reference when the call ends. A connector function that throws has a bug: core lets the
error through.

## 2. Profile and features

The profile is plain data with a zod schema in core. `createCore` checks it. The testkit checks the features against the
handlers (section 8).

```ts
export const ConnectorProfile = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), // what the application calls the connector by
  displayName: z.string().min(1), // a label for people
  // Hosts this connector may send credentials to. An entry is an exact host ("api.example.com") or a suffix
  // starting with "*." ("*.example.com", which does not match "example.com" itself). https only.
  allowedHosts: z.array(z.string().regex(hostPattern)).min(1).readonly(),
  limits: z.array(LimitRule).readonly(), // architecture 4.3
  timeoutMs: z.number().int().positive().optional(), // for requests that do not say; 30 s when absent
});

// What each object supports in one connector version: ObjectCapabilities (unified-model.md section 8) without
// `operations`.
export const FieldFeature = FieldCapability.unwrap()
  .extend({ writtenThrough: z.string().optional() }) // a unified field of the same object
  .readonly();
export type ObjectFeature = Omit<ObjectCapabilities, 'operations' | 'fields'> & {
  readonly fields: Readonly<Record<string, FieldFeature>>;
};
// ObjectFeature with exactly the unified fields of one object type. A connector types its features with it, so the
// compiler refuses a missing or unknown field, and a `writtenThrough` that is not a field of the object.
export type FeatureOf<K extends ObjectType> = Omit<ObjectFeature, 'fields'> & {
  readonly fields: Readonly<Record<UnifiedField<K>, FieldFeature & { readonly writtenThrough?: UnifiedField<K> }>>;
} & (K extends 'organization' ? Required<Pick<ObjectFeature, 'types'>> : object); // at least the type company
export type ObjectFeatures = { readonly [K in ObjectType]?: FeatureOf<K> };
```

The features of organizations list their `types`, `company` first. Every record carries the key of its type, and the
testkit reports a record whose type is not listed. A create without a `type` makes a company. `type` is `create_only`
wherever organizations can be created, with a create fixture that gives it.

Operations are not listed in the features. They are derived from which handler methods exist (section 4), so the two can
never disagree. `capabilities()` is built from the connection's version: its features, narrowed for the connection, plus
the derived operations, less any unified field the tenant's field definitions mark read-only (all of them, when it is
made of several). A write is listed when some field can be written by it. For `update`, a custom field counts too: when
`customFields` is true and the tenant has a definition that is not read-only and backs no unified field, `update` is
listed even if no unified field can be written by an update. A call checked before the definitions are looked up is
refused only for what no definitions could allow; the check with the definitions decides. A field whose vendor field
cannot be written, but which the connector writes through the vendor field of another unified field (a task's `done`
through its `taskStatus`), names that field in `writtenThrough`; core then narrows it by the definitions of that field
in place of its own, and leaves `writtenThrough` out of `capabilities()`. The testkit reports a `writtenThrough` that is
not a unified field of the object. Core refuses what is not listed with `unsupported`, so a handler is never called for
it. The one exception is a field listed as `writable: 'never'` given at its empty value (`false` or an empty list),
which core lets through, because a schema requires it; the handler writes nothing for it. The vendor limits and oddities
that capabilities cannot express go in the connector's README, for operators.

## 3. Sign-in

```ts
export interface ConnectorAuth {
  // The ways to sign in. Each is there only when the CRM has it and the options of the connector allow it.
  readonly oauth?: BrowserSignIn; // a person signs in to the CRM in the browser (three-legged OAuth)
  readonly clientCredentials?: DirectSignIn; // the CRM knows the application by its own id and secret (two-legged OAuth)
  readonly key?: DirectSignIn; // a key or a token that a person copies from the CRM
  readonly certificate?: DirectSignIn; // the CRM knows the application by a certificate

  // Returns auth_required when the grant is no longer valid ('invalid_grant' or the vendor's equivalent), which core
  // treats as final. Without a new refresh token in the answer, core keeps the old one.
  refresh?(ctx: AuthContext, credentials: Credentials): Promise<Outcome<Credentials>>;
  // How the credentials go on a request. Pure. Core calls it for every request with auth 'grant'.
  apply(credentials: Credentials): {
    readonly headers?: Readonly<Record<string, string>>;
    readonly query?: Readonly<Record<string, string>>;
  };
  // Ends the sign-in at the vendor. Absent when the vendor has no way to do that.
  revoke?(ctx: AuthContext, credentials: Credentials): Promise<Outcome<void>>;
}

export interface BrowserSignIn {
  readonly fields: readonly InputField[]; // what to ask before the sign-in; empty when nothing is needed
  readonly pkce: boolean;
  // Builds the address of the sign-in page. Pure.
  authorizationUrl(input: {
    returnUrl: string;
    state: string;
    pkceChallenge?: string;
    values: Readonly<Record<string, string>>;
  }): Outcome<string>;
  // Exchanges the code for credentials.
  exchange(
    ctx: AuthContext,
    input: {
      returnUrl: string;
      returned: Readonly<Record<string, string>>; // the query parameters the browser came back with
      pkceVerifier?: string;
      values: Readonly<Record<string, string>>;
    },
  ): Promise<Outcome<SignedIn>>;
}

export interface DirectSignIn {
  readonly fields: readonly InputField[];
  // Checks the answers with the CRM, with one cheap call, and gives the credentials to store.
  signIn(ctx: AuthContext, values: Readonly<Record<string, string>>): Promise<Outcome<SignedIn>>;
}

// SignedIn = { credentials: Credentials; tenant: TenantSummary }, one account per sign-in (unified-model.md section 10)
```

- A connector offers every way to sign in that its CRM has.
- `fields` say what to ask a person. Core checks that required answers are there and that the answer to a `choice` is one
  of its options, takes an empty answer as absent, and drops an answer to a field that is not there. The connector checks
  the rest: an answer that is wrong returns `validation_failed` with the key of its field as the path. Credentials the
  CRM refuses return `auth_required`.
- Core makes `state` and, when `pkce` is true, the verifier and its challenge (S256). It finds the sign-in by `state`, so
  the CRM must send it back as the query parameter `state`. The connector passes `state` and `returnUrl` on as they are.
- When the browser comes back with the parameter `error`, core ends the sign-in and does not call `exchange`.
- A connector turns what a person signs in with into credentials that need no refresh, or that last longer, when the CRM
  has a way to do that. It happens inside `exchange`, and nobody outside the connector knows. The credentials can be of
  the kind `api_key`, which core uses as they are and never renews.
- Values that later calls need (instance URL, API domain, data center) go in `credentials.attributes` or
  `tenant.attributes`. The connector defines and checks their shape with its own zod schema. Core treats them as an
  opaque string map.
- `AuthContext` gives the connector `http` (section 6) without grant credentials, the clock, the logger and the signal.
- A credential placed in a query parameter is removed from every URL core logs or puts in an error.

## 4. Object handlers

```ts
export interface ObjectHandler<R, C, U> {
  list?(ctx: CallContext, query: ListQuery): Promise<Outcome<Page<R>>>;
  get?(ctx: CallContext, id: RemoteId, options: ReadOptions): Promise<Outcome<R>>;
  create?(ctx: CallContext, input: C): Promise<Outcome<R>>;
  update?(ctx: CallContext, id: RemoteId, input: { changes: U; options: UpdateOptions }): Promise<Outcome<R>>;
  delete?(ctx: CallContext, id: RemoteId, options: DeleteOptions): Promise<Outcome<void>>;
  search?(ctx: CallContext, query: SearchQuery): Promise<Outcome<Page<R>>>;
  listDeleted?(ctx: CallContext, query: { since: Instant; cursor?: string }): Promise<Outcome<Page<DeletedRecord>>>;
}
// ReadOptions = Pick<ListQuery, 'fields'>.

export interface LeadHandler extends ObjectHandler<Lead, LeadCreate, LeadUpdate> {
  convert?(ctx: CallContext, id: RemoteId, input: LeadConvert): Promise<Outcome<LeadConvertResult>>;
}

// One entry per ObjectType, typed by the unified read, create and update types of that object.
export type ObjectHandlers = {
  readonly user?: ObjectHandler<User, never, never>;
  readonly organization?: ObjectHandler<Organization, OrganizationCreate, OrganizationUpdate>;
  readonly contact?: ObjectHandler<Contact, ContactCreate, ContactUpdate>;
  readonly lead?: LeadHandler;
  readonly deal?: ObjectHandler<Deal, DealCreate, DealUpdate>;
  readonly pipeline?: ObjectHandler<Pipeline, never, never>;
  readonly task?: ObjectHandler<Task, TaskCreate, TaskUpdate>;
  readonly call?: ObjectHandler<Call, CallCreate, CallUpdate>;
  readonly meeting?: ObjectHandler<Meeting, MeetingCreate, MeetingUpdate>;
  readonly note?: ObjectHandler<Note, NoteCreate, NoteUpdate>;
  readonly email?: ObjectHandler<LoggedEmail, LoggedEmailCreate, LoggedEmailUpdate>;
};
// Build this type as a mapped type over a single table of (ObjectType -> schemas) in core, so adding an object is one
// table entry. The table is the same one the `Crm` factory uses. LeadHandler is the one extension.

export interface FieldsHandler {
  // One page of the field definitions of one object in this tenant, standard and custom. Core asks again with the
  // page's nextCursor until a page has none, keeps the whole list, and fails with `internal` on a cursor that comes
  // back again (the same guard as every list). A vendor that gives every field in one answer returns one page.
  list(ctx: FieldsContext, objectType: ObjectType, cursor?: string): Promise<Outcome<Page<ConnectorField>>>;
  // Tenant settings the mappings need. Read once per connection and cached with the field definitions.
  settings(ctx: FieldsContext): Promise<Outcome<TenantSettings>>;
}
// FieldsContext is CallContext without `fields` (section 5). CallContext extends it, and it extends AuthContext.

// A FieldDefinition, and `html: true` on a textarea field that the vendor keeps as HTML. The application never sees it.
export const ConnectorField = FieldDefinition.extend({ html: z.literal(true).optional() });

export const TenantSettings = z
  .object({
    defaultCurrency: CurrencyCode.optional(),
    multiCurrency: z.boolean().optional(),
    timeZone: z.string().optional(), // IANA name
  })
  .readonly();
```

Rules for handlers:

- Input is already validated by core against the unified write schema and the tenant's field definitions. The
  handler maps it, sends it, maps the response. It does not validate unified input again.
- Vendor responses are parsed with the connector's own zod schemas of the vendor payload (`src/vendor/*.ts`), then
  mapped by pure functions (`src/map/*.ts`). A parse failure returns `response_invalid`, with the zod issues in its
  diagnostic.
- Vendor record schemas accept unknown properties (custom fields arrive as extra properties on several vendors) and
  hand them to the custom field mapper. They never strip them silently.
- Mapping functions are pure, total and tested with fixtures. They never call I/O. They take the field definitions
  and tenant settings as arguments; `ctx.fields` supplies them from core's cache.
- A vendor value that has no unified equivalent is not invented. Either it maps to a documented unified value, it
  goes into `customFields` under its field key, or the handler returns `response_invalid` and the mapping gap
  becomes a spec question.
- Core validates every handler result against the unified read schema and the field definitions before returning it
  to the host.
- `update` with `expectedVersion` when the vendor supports concurrency tokens sends it; when the vendor does not, and
  `optimisticConcurrency` is false, core rejects the call with `unsupported` before calling the handler.
- `search` returns only exact matches by the rules in architecture 5.1. Core's `fields/` exports the normalizers
  (`normalizeEmail`, `phoneDigits`, `normalizeDomain`, `normalizeName`) so every connector filters the same way.
- A custom field that the vendor keeps as HTML has the type `textarea` and `html: true` in its definition. The connector
  reads and sends its HTML as it is. Core turns it into plain text for the application, and plain text into HTML before
  the handler gets the write. HTML that shows no text is no value.
- A `clear` of a boolean custom field is sent as false when the vendor has no empty one.
- A vendor with a field for an organization's website and none for its domain gives `domain` from the website, and its
  connector passes every write through core's `domainToWebsite`. A `domain` alone is written as the website, and takes
  the place of the address that was there. With both, they must name the same domain, else the write is
  `validation_failed`. A `clear` of either one empties both. Such a `domain` is
  declared like `website`, with `writtenThrough: 'website'`.
- A connector whose vendor keeps a body as HTML uses core's `textToHtml` to send `body`, and `bodyOf` to read `body` and
  `bodyHtml`, so a plain body is the same text in every CRM.

## 5. Call context

```ts
export interface CallContext {
  readonly tenant: TenantSummary;
  readonly credentials: Credentials; // fresh: core refreshed it if needed
  readonly http: HttpClient; // adds grant auth, host check, limiter, retries, timeout
  readonly fields: FieldCache; // definitions(objectType) and settings(), from core's cache
  readonly clock: Clock;
  readonly logger: Logger;
  readonly signal: AbortSignal;
}
```

`FieldCache` calls the connector's `FieldsHandler` on a miss. `FieldsHandler` gets a `FieldsContext`, which has no
`fields`, so loading definitions can never ask the cache for definitions.

## 6. HTTP client and response classification

```ts
export interface HttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly url: string; // absolute https URL; its host must match allowedHosts
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?:
    | { readonly kind: 'json'; readonly value: JsonValue }
    | { readonly kind: 'form'; readonly value: Readonly<Record<string, string>> }
    | { readonly kind: 'text'; readonly value: string; readonly contentType: string }
    // A text that holds the credentials, only with auth 'grant'.
    | { readonly kind: 'signed'; readonly value: (credentials: Credentials) => string; readonly contentType: string };
  readonly operation: string; // "deal.list", used in logs, metrics and errors
  readonly retrySafe: boolean; // true for reads, and for writes with a vendor-honored idempotency key; any request is retried after rate_limited
  readonly auth: 'grant' | 'none' | { readonly kind: 'basic'; readonly user: string; readonly password: string };
  readonly timeoutMs?: number;
}

export interface HttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>; // lower-case names
  readonly bodyText: string;
}

export type Classification =
  | { readonly kind: 'ok'; readonly quota?: QuotaReading }
  | {
      readonly kind: 'retry';
      readonly afterMs?: number;
      readonly reason: ErrorCode;
      readonly quota?: QuotaReading;
      readonly diagnostic?: VendorDiagnostic;
    }
  | { readonly kind: 'error'; readonly error: ClassifiedError; readonly diagnostic?: VendorDiagnostic };

// Remaining quota the vendor reported in this response (architecture 4.3).
export type QuotaReading = {
  readonly rule: 'rate' | 'daily_quota';
  readonly remaining: number;
  readonly limit?: number;
  readonly resetsAt?: Instant;
};

export interface HttpClient {
  // Sends, applies core policy, classifies with `classify`. On 'ok' parses the body as JSON and returns it through
  // the schema. This is the single trust boundary where unknown data becomes typed.
  json<T>(
    request: HttpRequest,
    schema: z.ZodType<T>,
    classify: Classifier,
  ): Promise<Outcome<{ value: T; response: HttpResponse }>>;
  text(request: HttpRequest, classify: Classifier): Promise<Outcome<HttpResponse>>;
}
export type Classifier = (response: HttpResponse) => Classification;
```

- Before every send, core parses `url`, requires `https:`, and checks its host against `allowedHosts`. A
  miss returns `internal`, and nothing is sent.
- `JsonValue` is the JSON value type of request bodies and connector options, defined in core's `contract/`, and
  `JsonObject` is a `JsonValue` that is an object. A self-referencing type alias for JSON is the one documented
  exception to the no-recursion rule, limited to `JsonValue`'s declaration. Every function over it uses an explicit
  stack.
- Each connector has one `classify.ts` that knows the vendor's error shapes. Status codes alone are not enough for
  several vendors (errors inside 200 responses, several error codes under 400, partial success in batch calls).
  Classification reads the body when needed, with `parseJson(bodyText, schema)` from `@gimble/core/connector` and a schema of
  the vendor's error shape. The vendor notes in the connector's repository say which shapes exist.
- `classify.ts` writes the unified `message` itself and never copies the vendor's text into it. When the vendor names a
  field, `classify` reports it in `issues` under the unified field or field key.
- A classification of `auth_required` on a request with the grant makes core refresh the grant and send the request once
  more. Core does not look at the status code: which response means that the credentials were refused is the vendor's
  language. A permission the user lacks is `permission_denied`, never `auth_required`.
- Core handles: network errors, aborts, timeouts, refresh-and-retry, and retries per the policy.
- Core does not follow redirects. A redirect response goes to `classify` like any other, so credentials never reach a
  host that was not checked.

## 7. Pagination helpers

`nextCursor` is any string that lets the same method of the same adapter continue. Core wraps it before the client sees
it, together with the connector, its version and the operation, and unwraps it on the next call. So the handler gets
back exactly the string it returned, and the page goes to the version that made the cursor. A cursor from another
connector or operation, or from a version the connector no longer has, returns `validation_failed`.

A connector whose position has several parts packs them with `encodeCursor(fields)` and reads them with
`decodeCursor(cursor, schema)`, which returns an `Outcome`. Both are exported by `@gimble/core/connector`.

### Jobs

Some vendors do a write as a job: one call starts it, and another tells its status. A connector waits for the job with
`pollJob(ctx, check)`, exported by `@gimble/core/connector`, and never with a loop or a sleep of its own.

```ts
export function pollJob<T extends object>(
  ctx: Pick<CallContext, 'clock' | 'signal'>,
  check: () => Promise<Outcome<T | undefined>>, // undefined while the job runs
): Promise<Outcome<T>>;
```

- `pollJob` calls `check` at once, and again after each wait, until `check` returns a value or a failure, and returns
  that.
- The waits are the delays of the retry policy (architecture 4.2) without jitter: 500 ms, doubling, at most 30 s.
- When the next wait would end more than 2 minutes after the first call, it returns `timeout`, retryable, whose
  message says the change may have been made.
- When the core stops during a wait, it returns `aborted`.

## 8. Connector checks

The contract suite (section 9) fails a connector when any of these is true. They are faults in a connector's code, so
they are found when it is tested. `createCore` looks again only at the first two:

- the profile fails its schema;
- `versions` is empty, or `defaultVersion` is not one of its keys;
- an object has handlers but no entry in its version's `features`, or the reverse;
- an object's `fields` features leave out a field of its unified schema or name one that does not exist;
- an object has a `delete` handler but no `deletion`, or the reverse;
- `searchFields` is non-empty without a `search` handler, or the reverse;
- `auth` has no way to sign in, or two fields of one method have the same key;
- `optimisticConcurrency` is true for an object with no `update`.

## 9. Testkit contract suite

`@gimble/core/testkit` exports `runConnectorContract({ connector, fixtures })`. A connector's test file calls it
once, with a connector whose options turn on every way to sign in. It makes the checks of section 8, then runs for every version of the connector and, for each declared operation,
against the mock fetch:

1. A success response from fixtures maps to a value that passes the unified read schema and the fixture's field
   definitions.
2. Every error fixture classifies to its expected error code and retryability.
3. A list with two pages walks both pages and stops; a repeated cursor ends with `internal`.
4. A write sends a request whose body matches the recorded expected request fixture.
5. A refused access token on an OAuth grant triggers exactly one refresh and one retry.
6. A rate-limit response with a delay is retried after exactly that delay on the fake clock (no real waiting).
7. A record fixture with one custom field of every type the vendor has maps each to the right `CustomFieldValue`,
   and a write of each type sends the vendor's format back.
8. A request to a host outside `allowedHosts` is refused and the mock fetch is never called.
9. The generic client passes. It is one program in the testkit, written only against `Core` and `Crm`. It
   never looks inside the connector. It signs in, opens the connection, reads `capabilities()`,
   uses every operation and field listed, and checks that everything not listed returns `unsupported` without a
   request. It is the same code for every connector and version, and takes no connector-specific argument. The
   fixtures must give it something to use: the check fails, naming the version and object, for each listed operation
   no call fixture uses, each field listed as readable that no record returned by a successful call fixture holds, and
   each field listed as writable (not `never`) that no successful create or update fixture puts in its input.
10. Nothing of the vendor reaches the client: for every fixture, no returned error contains the vendor's name, code or
    message from that fixture.
11. Versions agree: the same record, given as a fixture in each version's format, has the same id and field keys.

Two more checks run once per version:

- `sign_in`: every way to sign in has a fixture and gives a connection, and every sign-in fixture has its way to sign in.
- `limits`: a limit rule's `credentialKinds` names only kinds of credentials that some sign-in fixture gives.

`runConnectorContract` returns a promise of a report. It does not call a test framework itself, so the testkit depends
on none. A connector's test asserts that the report has no failures, in whatever framework it uses. The testkit also
exports `contractChecks`, the name of every check in the order of the report, so the test can be one test per check that
share one run of the suite: each test then names its check when it fails, and the process's one-time warm-up is not
charged to a single test. Each entry:

```ts
{ check: CheckName; version?: string; objectType?: ObjectType } & ({ passed: true } | { passed: false; message: string })
```

- A check with no fault gives one passing entry. A check with faults gives one failing entry per fault, with the version
  and object of the fault when it has them.
- The check names are those of section 8 (`profile`, `versions`, `features`, `fields`, `deletion`, `search`, `sign_in`,
  `concurrency`), then `fixtures` and `limits`, then one name for each numbered check above: 1 `read`, 2 `errors`,
  3 `pages`, 4 `request`, 5 `refresh`, 6 `rate_limit`, 7 `custom_fields`, 8 `hosts`, 9 `client`, 10 `vendor_leak`,
  11 `agreement`.
- `fixtures` fails for a fixture version the connector does not have, for fixtures of an object that has no handlers in
  that version, and for a call fixture whose operation has no handler.

How the suite runs a call fixture, the way an application would:

- Each call fixture runs on a new connection of a new core, made with a storage in memory and a mock transport. It signs in
  with the first way that has a fixture, opens the connection with `connect`, and the call goes through the `Crm` the
  application would get. So core's checks of input and output are part of every check.
- The clock is a replay clock. Its time moves only when nothing else can run and no request is open: then the earliest
  `sleep` ends and the time moves to its end. So core's retries never wait, and a timeout never ends a request that a
  fixture is still answering.
- The suite wraps the connector's ways to sign in and `refresh`, its field handlers, the version's
  `narrow` and its pipeline `list`, so each request they send is answered from their fixture: `<version>/sign-in/<method>.json`,
  `<version>/fields/<object>.json`, `<version>/settings.json`, `<version>/capabilities.json` or
  `<version>/pipeline/list.json`. Core reads pipelines before a deal write that names a pipeline or a stage, so the
  pipeline list fixture answers that read and the deal fixture holds only the deal's own requests. Every other request
  is answered from the call fixture being run. After the last response of a fixture, its last response is sent again, so
  core's retries of a retryable error get the same answer.
- A request that no fixture answers fails the check that ran it, with a message that names the missing file.
- A sign-in gives the fixture's `values` to `create`. For `oauth`, the browser goes to the sign-in page and comes back
  with the fixture's `returned` and the `state` of that page's address.
- Check 1 passes when the call returns `ok`, and each fields fixture gives exactly its `definitions` through
  `crm.fields.list`. Each settings fixture runs the version's first call fixture with its handler replaced by one that
  reads the settings through the context core gave it and then stops the call; it passes when they are exactly the
  fixture's `settings`. A capabilities fixture passes when `crm.capabilities()` gives exactly its `capabilities`.
  Check 2 passes when the call returns its fixture's `code` and `retryable`.
- A call fixture whose `input` does not fit its operation fails the check that ran it.
- Check 11 compares the record each case returns with the record of the same case in the first version that has it:
  the id, and the field keys, with each custom field counted as `customFields.<key>`.
- Check 7 compares, for each call fixture whose `expect` gives `customFields`, the custom fields of the record the call
  returns; a call that returns no record fails. For each object with a fields fixture, it also fails when no call
  fixture returns a custom field of each type its custom definitions have (`unsupported` aside), and when no `create` or
  `update` fixture with a `request` writes a custom field of each of those types that is not read-only. Check 4 then
  checks the vendor format that write sends.
- Check 8 runs the version's first call fixture with its handler replaced by one that sends to `outside.invalid`
  through the context core gave it. It passes when the call returns `internal` and nothing was sent.
- Check 9 opens one more connection, with the version's sign-in, fields, settings and capabilities
  fixtures, and reads `capabilities()`, narrowed when the version narrows. It fails when that read fails, and when an
  operation the capabilities list on an object has no call fixture of that object and operation. It then calls every
  other operation the object has through `Crm`, one at a time, with fixed inputs that fit the operation and name no
  vendor. Each call must return `unsupported` and send no request.
- Check 10 looks at each error a call fixture returns. It fails when the error's `message`, or the `message` of one of
  its issues, contains the connector's `displayName` or any string of 8 or more characters from the bodies of the
  fixture's responses.

Fixture layout per connector: `test/fixtures/<version>/<object>/<case>.json` for one call,
`test/fixtures/<version>/fields/<object>.json` for the object's field definitions,
`test/fixtures/<version>/settings.json` for the tenant settings, `test/fixtures/<version>/capabilities.json` for what
`narrow` reads, and `test/fixtures/<version>/sign-in/<method>.json` for each way to sign in. Every fixture names its source.
Fixtures written from a call made by hand to a sandbox are scrubbed (see AGENTS.md). One call's fixture:

```ts
{
  source: string;                  // the vendor doc URL, or "sandbox YYYY-MM-DD"
  operation: Operation;            // unified-model.md section 8
  input?: JsonObject;              // what the call is given; see below
  request?: {                      // the request the handler must send (check 4)
    method: string; url: string; query?: Record<string, string>; body?: JsonValue;
  };
  responses: readonly { status: number; headers?: Record<string, string>; body: JsonValue | string }[];
  expect:
    | { ok: true; customFields?: CustomFields }             // check 7 compares customFields when given
    | { ok: false; code: ErrorCode; retryable: boolean };   // check 2
}
```

- `input` by operation: the query for `list` and `search`; the unified create value for `create`;
  `{ id, options? }` for `get` and `delete`; `{ id, changes, options? }` for `update`; `{ since, cursor? }` for
  `list_deleted`; `{ id, input }` for `convert`. `options` are those the `Crm` method takes.
- `responses` are sent in order, one per request: one entry for most cases, two for the two-page list of check 3.
- A fields file has `source`, `request?` and `responses` as above, and `definitions`: the `FieldDefinition` list the
  connector must return for those responses. A settings file has the same three, and `settings`: the expected
  `TenantSettings`. A capabilities file has the same three, and `capabilities`: the `Capabilities` that
  `crm.capabilities()` must give after `narrow` reads those responses; a version that narrows with requests needs one. A
  sign-in file has `source` and `responses` as above, the answers to the fields of the method as `values?`, and, for
  `oauth`, the parameters the browser brings back (without `state`) as `returned?`.
- The same `<case>` name under two versions is the same record in each version's format (check 11).
- `loadFixtures(directory)` reads the tree into one value, `{ [version]: { calls, fields, settings?, capabilities?, signIn } }`, and checks each file with a zod schema. A file outside the layout, a file that is not JSON, and a file
  that fails its schema are faults; if there is any, it throws a `UsageError` that lists every fault with its file and
  the place in the file. `runConnectorContract` takes that value and never reads files itself.

## 10. Test data generator

`@gimble/core/testkit` also exports `generate`, which makes sample records for a connector's tests against mocked
answers. `profile` is `plain` when absent.

The generator:

- Makes values for every unified object the connection lists in `capabilities()`, for every field listed there, and
  for every custom field in the connection's field definitions. It never makes a value for a field the connection
  does not list, and never writes a read-only field.
- Is deterministic: a seeded generator inside the testkit, no `Math.random`. The same seed gives the same values.
- Makes readable values from built-in word lists (ASCII source, invented and common words): first and last names,
  organization names, deal titles, task subjects, sentences for notes. No dependency for this.
- Keeps every value fictional: email addresses at `example.com`, `example.org` and `example.net` (reserved by
  RFC 2606), with the time given as `now` in it, phone numbers in the range 555-0100 to 555-0199, web sites under `example.com`, invented
  street names.
- Makes values per field type: text and textarea of several lengths up to the definition's `maxLength` (255 when it
  has none); number, percent and money as decimal strings with at most the definition's `decimals` (2 when it has
  none); dates and date-times inside one year around `now`; `enum` and `multi_enum`
  only from the field's options; `reference` and `user` only to the records and users given as `refs`; boolean both ways.
- Makes values for unified fields from one table of value makers in the testkit, typed as a mapped type over core's
  object schemas, so the compiler fails when a unified field has no maker. The schemas stay the one source of each
  field's shape; the table only chooses sample values.
- Has two profiles. `plain` makes typical values. `hard` adds names with apostrophes and quotes (O'Brien), letters
  outside ASCII written in source as `\u` escapes, the largest and smallest numbers the field's decimals allow, and
  clearing every optional field on update.
- Writes what any connection can take: a pipeline and its stage together, the start and the end of a meeting together,
  links only to the types that `maxLinks` allows, a field the schema requires and the connection cannot write at its
  empty value, `done` or `taskStatus` of a task but never both, because only the CRM knows which statuses are done, a
  lost reason only with a lost stage, a call from a minute to less than a day long, and the
  outcome of a call only when it is outbound.
