import { ConnectorProfile, type CrmConnector } from '../contract/connector.js';
import type { Clock } from '../contract/services.js';
import { UsageError } from '../contract/usage-error.js';
import { backgroundClock, createEnvironment, type Runtime } from '../runtime/environment.js';
import { createLimiter } from '../runtime/limiter.js';
import { versionOf } from '../runtime/session.js';
import type { AuthOption, ConnectorHandle, ConnectorInfo, Core, CoreInput } from './api.js';
import { deleteConnection, openConnection } from './connections.js';
import { statusOf } from './contents.js';
import type { CoreContext } from './context.js';
import { createDirectAuth } from './direct.js';
import { createFlowAuth, returnFromCrm, startSignIn } from './flow.js';
import { createLifecycle } from './lifecycle.js';
import { createRecords } from './records.js';
import { startUpkeep } from './upkeep.js';
import { createVault } from './vault.js';

/** Finds the connectors by name, and what is wrong with them before anyone signs in. */
function byName(connectors: readonly CrmConnector[]): ReadonlyMap<string, CrmConnector> {
  const found = new Map<string, CrmConnector>();
  for (const connector of connectors) {
    const { name, defaultVersion } = connector;
    const isValid = ConnectorProfile.safeParse(connector).success && versionOf(connector, defaultVersion) !== undefined;
    if (!isValid) throw new UsageError(`The connector "${name}" is not a valid CrmConnector.`);
    if (found.has(name)) throw new UsageError(`Two connectors have the name "${name}".`);
    found.set(name, connector);
  }
  return found;
}

function describeConnector({ name, displayName, auth }: CrmConnector): ConnectorInfo {
  const { oauth, clientCredentials, key, certificate } = auth;
  const direct = { clientCredentials, key, certificate } as const;
  const methods: readonly AuthOption[] = [
    ...(oauth === undefined ? [] : [{ method: 'oauth', flow: true, fields: oauth.fields } as const]),
    ...(['clientCredentials', 'key', 'certificate'] as const).flatMap((method) => {
      const fields = direct[method]?.fields;
      return fields === undefined ? [] : [{ method, flow: false, fields }];
    }),
  ];
  return { name, displayName, auth: methods };
}

function handleOf(ctx: CoreContext, connector: CrmConnector): ConnectorHandle {
  const { env, records, lifecycle } = ctx;
  const { name } = connector;
  return {
    name,
    auth: {
      oauth: createFlowAuth(ctx, connector),
      clientCredentials: createDirectAuth(ctx, connector, 'clientCredentials'),
      key: createDirectAuth(ctx, connector, 'key'),
      certificate: createDirectAuth(ctx, connector, 'certificate'),
      status: (id) =>
        lifecycle.run(async () => statusOf((await records.read({ id, type: name })).contents, env.clock.now())),
      delete: (id) => lifecycle.run(() => deleteConnection(ctx, connector, id)),
    },
    connect: (id) => lifecycle.run(() => openConnection(ctx, connector, id)),
  };
}

/** The parts of the outside that tests replace. */
export interface Outside extends Omit<Runtime, 'logger'> {
  /** The clock that the upkeep waits on between its rounds. */
  readonly upkeepClock?: Clock;
}

/** `createCore` with the parts of the outside that tests replace. */
export function assemble(input: CoreInput, { upkeepClock = backgroundClock, ...runtime }: Outside = {}): Core {
  const { encryptionKey, storage, transport, logger } = input;
  const env = createEnvironment({ ...runtime, logger });
  const ctx: CoreContext = {
    env,
    records: createRecords({ env, vault: createVault(encryptionKey), store: storage.credentials() }),
    transport,
    connectors: byName(input.connectors),
    limiter: createLimiter(env),
    lifecycle: createLifecycle({
      storage,
      transport,
      // The upkeep alone must not keep a process alive.
      upkeep: () => startUpkeep(ctx, upkeepClock),
    }),
  };
  const { connectors, lifecycle } = ctx;
  const handles = new Map([...connectors].map(([name, connector]) => [name, handleOf(ctx, connector)]));
  transport.onSignInStarted((arrival) => lifecycle.run(() => startSignIn(ctx, arrival)));
  transport.onSignInReturned((arrival) => lifecycle.run(() => returnFromCrm(ctx, arrival)));
  return {
    start: () => lifecycle.start(),
    stop: () => lifecycle.stop(),
    connectors: () => [...connectors.values()].map(describeConnector),
    connector: (name) => {
      const handle = handles.get(name);
      if (handle === undefined) throw new UsageError(`There is no connector "${name}". connectors() lists them.`);
      return handle;
    },
  };
}

/**
 * Makes the core from a storage, a transport and the connectors, each an object that the application made with its own
 * options. Nothing happens until `start` is called.
 */
export function createCore(input: CoreInput): Core {
  return assemble(input);
}
