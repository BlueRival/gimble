import type { ConnectorAuth, ConnectorVersion, ObjectHandlers } from '../../src/contract/connector.js';
import type { ConnectionData, LimitRule } from '../../src/model/connection.js';
import type { Clock, Limiter } from '../../src/contract/services.js';
import { createCrm } from '../../src/runtime/crm.js';
import { createEnvironment } from '../../src/runtime/environment.js';
import { createLimiter } from '../../src/runtime/limiter.js';
import { openSession, versionOf } from '../../src/runtime/session.js';
import { oauthConnection } from '../samples/connections.js';
import { definition } from '../samples/fields.js';
import { features } from '../samples/features.js';
import { fakeClock, json, mockFetch } from '@gimble/core/testkit';
import { mockConnector, mockVersion } from './mock-connector.js';
import { mockLogger } from './mock-logger.js';
import { mockStore } from './mock-store.js';

interface Parts {
  readonly objects?: ObjectHandlers;
  readonly version?: Partial<ConnectorVersion>;
  readonly versions?: Readonly<Record<string, ConnectorVersion>>;
  readonly versionName?: string;
  readonly auth?: Partial<ConnectorAuth>;
  readonly limits?: readonly LimitRule[];
  readonly limiter?: Limiter;
  readonly clock?: Clock;
  readonly data?: ConnectionData;
  readonly answer?: Parameters<typeof mockFetch>[0];
}

/** A connector whose deals have the custom field `tier`. */
function connectorOf({ objects = {}, version, versions, limits = [], auth }: Parts) {
  const v2 = mockVersion({
    objects,
    features: Object.fromEntries(Object.keys(objects).map((objectType) => [objectType, features()])),
    fields: {
      list: async (_ctx, objectType) => ({ ok: true, value: { items: objectType === 'deal' ? [definition()] : [] } }),
      settings: async () => ({ ok: true, value: {} }),
    },
    ...version,
  });
  return mockConnector({ limits, auth: { ...mockConnector().auth, ...auth }, versions: versions ?? { v2 } });
}

/** Opens a connection to a connector whose deals have the custom field `tier`. */
export function openCrm(parts: Parts = {}) {
  const { versionName = 'v2', data = oauthConnection(), answer = () => json(200, {}) } = parts;
  const own = fakeClock();
  const { clock = own, limiter = createLimiter({ clock }) } = parts;
  const [web, store, log] = [mockFetch(answer), mockStore(data), mockLogger()];
  const connector = connectorOf(parts);
  const used = versionOf(connector, versionName);
  if (used === undefined) throw new Error(`The connector has no version ${versionName}`);
  const stopping = new AbortController();
  const refused: string[] = [];
  const session = openSession({
    env: createEnvironment({ clock, fetch: web.fetch, logger: log.logger }),
    connector,
    connectionId: 'c-7',
    versionName,
    version: used,
    data,
    update: store.update,
    limiter,
    ttlMs: 600_000,
    signal: stopping.signal,
    refused: async (reference) => {
      refused.push(reference);
      return new Error('Sign in again.');
    },
  });
  const stop = () => {
    stopping.abort();
  };
  return { crm: createCrm(session), clock: own, web, store, log, refused, stop };
}
