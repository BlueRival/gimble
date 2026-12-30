import type { AuthContext, CallContext, ConnectorVersion, CrmConnector, FieldsContext } from '../contract/connector.js';
import type { Outcome } from '../contract/outcome.js';
import type { Limiter } from '../contract/services.js';
import type { ConnectionData } from '../model/connection.js';
import type { Environment } from './environment.js';
import { createFacts, type Facts } from './facts.js';
import { createGrant, type Grant, type UpdateConnection } from './grant.js';
import { aborted, type Access, createHttpClient } from './http.js';
import { limitsFor } from './limits.js';
import type { Origin } from './report.js';
import { signInContext } from './sign-in-context.js';

export interface SessionSettings {
  readonly env: Environment;
  readonly connector: CrmConnector;
  readonly connectionId: string;
  /** The version that the connection uses. The connector must have it. */
  readonly versionName: string;
  readonly version: ConnectorVersion;
  readonly data: ConnectionData;
  readonly update: UpdateConnection;
  readonly limiter: Limiter;
  /** How long definitions, features and pipelines are kept. */
  readonly ttlMs: number;
  /** Ends every call. A refresh that was already sent goes on, so that its token is saved. */
  readonly signal: AbortSignal;
  /** Makes the error to throw when the CRM no longer accepts the credentials, and notes that it does not. */
  readonly refused: (reference: string) => Promise<Error>;
}

/** What one open connection holds in memory. */
export interface Session {
  readonly env: Environment;
  /** The name of the connector. */
  readonly connector: string;
  readonly versionName: string;
  /** The version that the connection uses. */
  readonly current: ConnectorVersion;
  readonly facts: Facts;
  readonly signal: AbortSignal;
  origin: (versionName: string) => Origin;
  version: (versionName: string) => ConnectorVersion | undefined;
  /** What a handler of this version may use, with credentials that are valid now. */
  context: (versionName: string) => Promise<Outcome<CallContext>>;
  refused: (reference: string) => Promise<Error>;
}

/** The adapter with this name, when the connector has it. */
export function versionOf({ versions }: CrmConnector, name: string): ConnectorVersion | undefined {
  return Object.hasOwn(versions, name) ? versions[name] : undefined;
}

export interface GrantParts {
  readonly env: Environment;
  readonly connector: CrmConnector;
  readonly origin: Origin;
  readonly data: ConnectionData;
  readonly update: UpdateConnection;
}

/** Keeps the credentials of one connection valid with the refresh of its connector. */
export function grantOf({ env, connector, origin, data, update }: GrantParts): Grant {
  const { auth, allowedHosts, timeoutMs } = connector;
  const refresh = auth.refresh?.bind(auth);
  // It has a signal of its own, because stopping the core must not stop a refresh.
  const context = (signal: AbortSignal): AuthContext => signInContext(env, origin, { allowedHosts, timeoutMs, signal });
  return createGrant({
    clock: env.clock,
    connection: data,
    update,
    refresh: refresh && ((credentials, signal) => refresh(context(signal), credentials)),
  });
}

function accessFor({ connector, data, limiter }: SessionSettings, grant: Grant): Access {
  return {
    current: () => grant.current(),
    renew: (refused) => grant.renew(refused),
    apply: (credentials) => connector.auth.apply(credentials),
    limiter,
    limits: (operation) => limitsFor(connector, data, operation),
  };
}

type Open = (versionName: string) => Promise<Outcome<FieldsContext>>;

/** Gives the context of one call, with credentials that are valid now, until the core stops. */
function openerOf(settings: SessionSettings, grant: Grant, origin: Session['origin']): Open {
  const { env, connector, data, signal } = settings;
  const { clock, logger } = env;
  const access = accessFor(settings, grant);
  // A call, so the check after an await reads the signal again.
  const isStopped = () => signal.aborted;
  return async (versionName) => {
    if (isStopped()) return aborted;
    const credentials = await grant.current();
    if (isStopped()) return aborted;
    if (!credentials.ok) return credentials;
    const { allowedHosts, timeoutMs } = connector;
    const http = createHttpClient({ env, origin: origin(versionName), allowedHosts, timeoutMs, signal, access });
    return { ok: true, value: { tenant: data.tenant, credentials: credentials.value, http, clock, logger, signal } };
  };
}

function contextOf(open: Open, facts: Facts): Session['context'] {
  return async (versionName) => {
    const opened = await open(versionName);
    return opened.ok ? { ok: true, value: { ...opened.value, fields: facts.fields } } : opened;
  };
}

/** Puts together what a connection needs. It sends nothing. */
export function openSession(settings: SessionSettings): Session {
  const { env, connector, connectionId, versionName, version, signal, refused } = settings;
  const origin = (name: string): Origin => ({ connector: connector.name, version: name, connectionId });
  const ownOrigin = origin(versionName);
  const grant = grantOf({ ...settings, origin: ownOrigin });
  const open = openerOf(settings, grant, origin);
  const facts = createFacts({
    env,
    origin: ownOrigin,
    ttlMs: settings.ttlMs,
    version,
    open: () => open(versionName),
  });
  return {
    env,
    connector: connector.name,
    versionName,
    current: version,
    facts,
    signal,
    origin,
    version: (name) => versionOf(connector, name),
    context: contextOf(open, facts),
    refused,
  };
}
