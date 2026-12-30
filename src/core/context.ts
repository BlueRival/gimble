import type { CrmConnector } from '../contract/connector.js';
import type { Limiter } from '../contract/services.js';
import type { Transport } from '../contract/transport.js';
import type { ConnectionData, SignedIn } from '../model/connection.js';
import { AuthorizationId } from '../model/primitives.js';
import type { Environment } from '../runtime/environment.js';
import type { Lifecycle } from './lifecycle.js';
import type { Records } from './records.js';

/** What the parts of the core have in common. */
export interface CoreContext {
  readonly env: Environment;
  readonly records: Records;
  readonly transport: Pick<Transport, 'signInUrl' | 'returnUrl'>;
  readonly connectors: ReadonlyMap<string, CrmConnector>;
  /** One for everything that is sent, so that all connections to one account stay within its limits together. */
  readonly limiter: Limiter;
  readonly lifecycle: Lifecycle;
}

/** The time in so many milliseconds, as it is stored. */
export function momentIn({ clock }: Environment, ms: number): string {
  return new Date(clock.now() + ms).toISOString();
}

/** A connection that has just signed in. */
export function newConnection({ random }: Environment, signedIn: SignedIn): ConnectionData {
  return { ...signedIn, authorizationId: AuthorizationId.parse(random.id()), revision: 0 };
}
