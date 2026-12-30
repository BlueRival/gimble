import type { AuthMethod, CrmConnector, ObjectType, Operation } from '../index.js';
import type {
  AuthContext,
  CallContext,
  ConnectorAuth,
  ConnectorVersion,
  DirectSignIn,
  Failure,
  FieldsHandler,
  HttpClient,
  HttpRequest,
  LeadHandler,
  ObjectFeatures,
  ObjectHandlers,
  Outcome,
  SignedIn,
} from '../connector.js';
import { fixtureHeader } from './fixture-network.js';

function tagged(http: HttpClient, file: string): HttpClient {
  const tag = (request: HttpRequest): HttpRequest => ({
    ...request,
    headers: { ...request.headers, [fixtureHeader]: file },
  });
  return {
    json: (request, schema, classify) => http.json(tag(request), schema, classify),
    text: (request, classify) => http.text(tag(request), classify),
  };
}

function within<C extends AuthContext>(ctx: C, file: string): C {
  return { ...ctx, http: tagged(ctx.http, file) };
}

/** Every way to sign in, in the order in which the testkit chooses one. */
export const authMethods = [
  'oauth',
  'clientCredentials',
  'key',
  'certificate',
] as const satisfies readonly AuthMethod[];

/** Hears of the credentials that a sign-in gave. */
type Heard = (signedIn: SignedIn) => void;

const noting =
  (heard: Heard) =>
  (outcome: Outcome<SignedIn>): Outcome<SignedIn> => {
    if (outcome.ok) heard(outcome.value);
    return outcome;
  };

function direct(given: DirectSignIn | undefined, file: string, heard: Heard): DirectSignIn | undefined {
  if (given === undefined) return undefined;
  const { fields, signIn } = given;
  return { fields, signIn: async (ctx, values) => noting(heard)(await signIn(within(ctx, file), values)) };
}

/** The ways to sign in with their requests marked, and `refresh` marked with the fixture of the way in use. */
function markedAuth(auth: ConnectorAuth, { version, method, heard }: Marking): ConnectorAuth {
  const { oauth, refresh, ...others } = auth;
  const fileOf = (name: AuthMethod) => `${version}/sign-in/${name}.json`;
  const [clientCredentials, key, certificate] = (['clientCredentials', 'key', 'certificate'] as const).map((name) =>
    direct(auth[name], fileOf(name), heard),
  );
  return {
    ...others,
    ...(oauth && {
      oauth: {
        ...oauth,
        exchange: async (ctx, input) => noting(heard)(await oauth.exchange(within(ctx, fileOf('oauth')), input)),
      },
    }),
    ...(clientCredentials && { clientCredentials }),
    ...(key && { key }),
    ...(certificate && { certificate }),
    ...(refresh && { refresh: async (ctx, credentials) => refresh(within(ctx, fileOf(method)), credentials) }),
  };
}

function fieldsOf(fields: FieldsHandler, version: string): FieldsHandler {
  return {
    list: (ctx, objectType, cursor) =>
      fields.list(within(ctx, `${version}/fields/${objectType}.json`), objectType, cursor),
    settings: (ctx) => fields.settings(within(ctx, `${version}/settings.json`)),
  };
}

/** The object handlers with the requests of `pipeline.list`, which core reads as a fact, marked with its fixture. */
function objectsOf({ objects }: ConnectorVersion, version: string): ObjectHandlers {
  const pipeline = objects.pipeline;
  const list = pipeline?.list;
  if (list === undefined) return objects;
  const file = `${version}/pipeline/list.json`;
  return { ...objects, pipeline: { ...pipeline, list: (ctx, query) => list(within(ctx, file), query) } };
}

/** The version with the requests of its field handlers, `narrow` and pipeline list marked with their fixture files. */
function marked(given: ConnectorVersion, version: string): ConnectorVersion {
  const { narrow } = given;
  const file = `${version}/capabilities.json`;
  return {
    ...given,
    fields: fieldsOf(given.fields, version),
    objects: objectsOf(given, version),
    ...(narrow && { narrow: (ctx: CallContext, features: ObjectFeatures) => narrow(within(ctx, file), features) }),
  };
}

/** How `fixtureConnector` marks a connector. */
export interface Marking {
  readonly version: string;
  /** The way to sign in that the connection uses. */
  readonly method: AuthMethod;
  readonly heard: Heard;
}

/**
 * The connector with every request of its sign-ins, field definitions, settings, `narrow` and pipeline list marked with
 * the fixture file of `version` that answers it. Core reads pipelines before a deal write, so `pipeline/list.json`
 * answers that read in every call. Requests of the other object handlers are not marked: the call fixture that runs
 * answers them. New connections use `version`.
 */
export function fixtureConnector(connector: CrmConnector, marking: Marking): CrmConnector {
  const { version } = marking;
  const { versions, auth } = connector;
  const given = versions[version];
  return {
    ...withParts(connector),
    auth: markedAuth(auth, marking),
    versions: given === undefined ? versions : { ...versions, [version]: marked(given, version) },
    defaultVersion: version,
  };
}

/** The parts of a connector by name, because an object made by a class does not spread. */
export function withParts(connector: CrmConnector, changes: Partial<CrmConnector> = {}): CrmConnector {
  const { name, displayName, allowedHosts, limits, timeoutMs, auth, versions, defaultVersion } = connector;
  const timeout = timeoutMs === undefined ? {} : { timeoutMs };
  return { name, displayName, allowedHosts, limits, ...timeout, auth, versions, defaultVersion, ...changes };
}

/** A handler that every operation accepts in place of its own. It gets the context core gives every handler. */
export type Probe = (ctx: CallContext) => Promise<Failure>;

/** The place of one handler: its version, object and the name of the handler function. */
export interface HandlerPlace {
  readonly version: string;
  readonly objectType: ObjectType;
  readonly handler: keyof LeadHandler;
}

/** The connector with one handler replaced by `probe`. The rest stays as it is. */
export function withProbe(connector: CrmConnector, place: HandlerPlace, probe: Probe): CrmConnector {
  const { version, objectType, handler } = place;
  const given = connector.versions[version];
  if (given === undefined) return connector;
  const objects: ObjectHandlers = {
    ...given.objects,
    [objectType]: { ...given.objects[objectType], [handler]: probe },
  };
  return withParts(connector, { versions: { ...connector.versions, [version]: { ...given, objects } } });
}

/** The name of the handler function of each operation. */
export const handlerOf: Readonly<Record<Operation, keyof LeadHandler>> = {
  list: 'list',
  get: 'get',
  create: 'create',
  update: 'update',
  delete: 'delete',
  search: 'search',
  list_deleted: 'listDeleted',
  convert: 'convert',
};
