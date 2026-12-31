import { z } from 'zod';
import { type Credentials, LimitRule, type SignedIn, type TenantSummary } from '../model/connection.js';
import { fieldDefinitionShape, withLimits } from '../model/fields.js';
import {
  type DeletedRecord,
  FieldCapability,
  type ListQuery,
  type ObjectCapabilities,
  type ObjectType,
  type Page,
  type SearchQuery,
} from '../model/operations.js';
import type { Lead, LeadConvert, LeadConvertResult, LeadCreate, LeadUpdate } from '../model/people.js';
import type { InputField } from '../model/input.js';
import { CurrencyCode, type Instant, type RemoteId } from '../model/primitives.js';
import type { DeleteOptions, UpdateOptions } from '../model/shared.js';
import type { HttpClient } from './http.js';
import type { CreateOf, RecordOf, UnifiedField, UpdateOf } from './objects.js';
import type { Outcome } from './outcome.js';
import type { Clock, Logger } from './services.js';

const hostPattern = /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;

/** What is true of a connector in every version. */
export const ConnectorProfile = z.object({
  /** What the application calls the connector by, such as "example-crm". */
  name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  /** A label for people, for example in a list of systems to connect. */
  displayName: z.string().min(1),
  /**
   * The hosts that may receive credentials: exact names, or suffixes such as "*.example.com", which does not match
   * "example.com" itself.
   */
  allowedHosts: z.array(z.string().regex(hostPattern)).min(1).readonly(),
  limits: z.array(LimitRule).readonly(),
  /** How long one try of a request may take, for requests that do not say. Absent or undefined means 30 seconds. */
  timeoutMs: z.number().int().positive().optional(),
});
export type ConnectorProfile = Readonly<z.infer<typeof ConnectorProfile>>;

/** What a connector declares for one unified field: its capability, before core narrows it for the tenant. */
export const FieldFeature = FieldCapability.unwrap()
  .extend({
    /**
     * The unified field whose vendor field takes a write of this one, when that is not the vendor field that backs
     * this one on read. Core then narrows this field by the tenant's definitions of that field.
     */
    writtenThrough: z.string().exactOptional(),
  })
  .readonly();
export type FieldFeature = z.infer<typeof FieldFeature>;

type FeatureSettings = Omit<ObjectCapabilities, 'operations' | 'fields'>;

/** What one object of any type supports in one connector version. The operations follow from the handlers. */
export type ObjectFeature = FeatureSettings & {
  /** One entry for each unified field of the object, by its name. */
  readonly fields: Readonly<Record<string, FieldFeature>>;
};

/** What the objects of type `K` support: `ObjectFeature` with exactly the unified fields of that type. */
export type FeatureOf<K extends ObjectType> = FeatureSettings & {
  readonly fields: Readonly<Record<UnifiedField<K>, FieldFeature & { readonly writtenThrough?: UnifiedField<K> }>>;
} & (K extends 'organization' ? Required<Pick<FeatureSettings, 'types'>> : object);

/** What each object supports in one connector version. */
export type ObjectFeatures = { readonly [K in ObjectType]?: FeatureOf<K> };

/** Settings of the tenant that mappings need. */
export const TenantSettings = z
  .strictObject({
    defaultCurrency: CurrencyCode.exactOptional(),
    multiCurrency: z.boolean().exactOptional(),
    /** An IANA time zone name. */
    timeZone: z.string().exactOptional(),
  })
  .readonly();
export type TenantSettings = z.infer<typeof TenantSettings>;

/** What an auth function may use. `http` refuses requests with `auth: 'grant'`. */
export interface AuthContext {
  readonly http: HttpClient;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly signal: AbortSignal;
}

/** What loading field definitions may use. */
export interface FieldsContext extends AuthContext {
  readonly tenant: TenantSummary;
  /** Refreshed when needed. */
  readonly credentials: Credentials;
}

/**
 * A field definition as a connector gives it. `html` marks a field of the type `textarea` that the CRM keeps as HTML:
 * the connector reads and writes its HTML, and Gimble turns it into plain text for the application and back.
 */
export const ConnectorField = withLimits(
  z.strictObject({ ...fieldDefinitionShape, html: z.literal(true).exactOptional() }),
)
  .refine((field) => field.html === undefined || field.type === 'textarea', {
    path: ['html'],
    error: 'Only a field of the type textarea is kept as HTML.',
  })
  .readonly();
export type ConnectorField = z.infer<typeof ConnectorField>;

/** Field definitions and settings of the tenant, from the cache of the handle. */
export interface FieldCache {
  definitions: (objectType: ObjectType) => Promise<Outcome<readonly ConnectorField[]>>;
  settings: () => Promise<Outcome<TenantSettings>>;
}

/** What an object handler may use. `http` adds the grant. */
export interface CallContext extends FieldsContext {
  readonly fields: FieldCache;
}

/** The answers of a person to the fields of a sign-in method, by key. Only the ones that were filled in. */
export type Answers = Readonly<Record<string, string>>;

export interface AuthorizationInput {
  /** Where the CRM must send the browser back to. */
  readonly returnUrl: string;
  /** The CRM must send it back as the query parameter `state`. */
  readonly state: string;
  /** Present when the method uses PKCE. The method of the challenge is S256. */
  readonly pkceChallenge?: string;
  readonly values: Answers;
}

export interface ExchangeInput {
  /** The same as in the address of the sign-in page. */
  readonly returnUrl: string;
  /** The query parameters the browser came back with. */
  readonly returned: Readonly<Record<string, string>>;
  readonly pkceVerifier?: string;
  readonly values: Answers;
}

/** A sign-in in the browser, on a page of the CRM. */
export interface BrowserSignIn {
  /** What to ask before the sign-in. Empty when nothing is needed. */
  readonly fields: readonly InputField[];
  /** Whether it uses PKCE. Gimble makes the verifier and the challenge. */
  readonly pkce: boolean;
  /**
   * Builds the address of the sign-in page. An answer that is wrong returns `validation_failed` with the key of its
   * field as the path.
   */
  authorizationUrl: (input: AuthorizationInput) => Outcome<string>;
  /** Exchanges the code for credentials. */
  exchange: (ctx: AuthContext, input: ExchangeInput) => Promise<Outcome<SignedIn>>;
}

/** A sign-in with values that a person fills in, such as a key. No browser is needed. */
export interface DirectSignIn {
  readonly fields: readonly InputField[];
  /**
   * Checks the answers with the CRM. An answer that is wrong returns `validation_failed` with the key of its field as
   * the path, and credentials the CRM refuses return `auth_required`.
   */
  signIn: (ctx: AuthContext, values: Answers) => Promise<Outcome<SignedIn>>;
}

/** The ways to sign in. Each is there only when the CRM has it and the options of the connector allow it. */
export interface SignInMethods {
  /** A person signs in to the CRM in the browser (three-legged OAuth). */
  readonly oauth?: BrowserSignIn;
  /** The CRM knows the application by its own id and secret (two-legged OAuth). */
  readonly clientCredentials?: DirectSignIn;
  /** A key or a token that a person copies from the CRM. */
  readonly key?: DirectSignIn;
  /** The CRM knows the application by a certificate. */
  readonly certificate?: DirectSignIn;
}

export interface ConnectorAuth extends SignInMethods {
  /**
   * Returns `auth_required` when the grant is no longer valid. Gimble then stops using it. Credentials without a
   * refresh token mean that the old one stays valid. Absent when no credentials of this connector end.
   */
  refresh?: (ctx: AuthContext, credentials: Credentials) => Promise<Outcome<Credentials>>;
  /** How the credentials go on a request. */
  apply: (credentials: Credentials) => {
    readonly headers?: Readonly<Record<string, string>>;
    readonly query?: Readonly<Record<string, string>>;
  };
  /** Absent when the vendor has no way to revoke. */
  revoke?: (ctx: AuthContext, credentials: Credentials) => Promise<Outcome<void>>;
}

export type ReadOptions = Pick<ListQuery, 'fields'>;
export interface DeletedQuery {
  readonly since: Instant;
  readonly cursor?: string;
}

/**
 * The operations of one object. A method that is absent is not supported. `nextCursor` is any text that lets the
 * same method continue; Gimble wraps it before the application sees it.
 */
export interface ObjectHandler<R, C, U> {
  list?: (ctx: CallContext, query: ListQuery) => Promise<Outcome<Page<R>>>;
  get?: (ctx: CallContext, id: RemoteId, options: ReadOptions) => Promise<Outcome<R>>;
  create?: (ctx: CallContext, input: C) => Promise<Outcome<R>>;
  update?: (
    ctx: CallContext,
    id: RemoteId,
    input: { readonly changes: U; readonly options: UpdateOptions },
  ) => Promise<Outcome<R>>;
  delete?: (ctx: CallContext, id: RemoteId, options: DeleteOptions) => Promise<Outcome<void>>;
  search?: (ctx: CallContext, query: SearchQuery) => Promise<Outcome<Page<R>>>;
  listDeleted?: (ctx: CallContext, query: DeletedQuery) => Promise<Outcome<Page<DeletedRecord>>>;
}

export interface LeadHandler extends ObjectHandler<Lead, LeadCreate, LeadUpdate> {
  convert?: (ctx: CallContext, id: RemoteId, input: LeadConvert) => Promise<Outcome<LeadConvertResult>>;
}

export type ObjectHandlers = {
  readonly [K in ObjectType]?: K extends 'lead' ? LeadHandler : ObjectHandler<RecordOf<K>, CreateOf<K>, UpdateOf<K>>;
};

export interface FieldsHandler {
  /**
   * One page of the fields of one object in this tenant, standard and custom. Core asks for the next page with the
   * page's `nextCursor` until a page has none, and keeps the whole list.
   */
  list: (ctx: FieldsContext, objectType: ObjectType, cursor?: string) => Promise<Outcome<Page<ConnectorField>>>;
  settings: (ctx: FieldsContext) => Promise<Outcome<TenantSettings>>;
}

/** The adapter for one version of the vendor's API. */
export interface ConnectorVersion {
  readonly features: ObjectFeatures;
  readonly objects: ObjectHandlers;
  readonly fields: FieldsHandler;
  /** Removes what the plan or permissions of one connection do not allow. */
  narrow?: (ctx: CallContext, features: ObjectFeatures) => Promise<Outcome<ObjectFeatures>>;
}

/**
 * The one interface between Gimble and a CRM. A connector package exports a class of this. It takes its own options,
 * and throws `UsageError` when they are wrong. It knows nothing of storages and transports.
 */
export interface CrmConnector extends ConnectorProfile {
  readonly auth: ConnectorAuth;
  readonly versions: Readonly<Record<string, ConnectorVersion>>;
  /** The version of new connections. A key of `versions`. */
  readonly defaultVersion: string;
}
