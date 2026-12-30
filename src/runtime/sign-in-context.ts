import type { AuthContext } from '../contract/connector.js';
import type { Environment } from './environment.js';
import { createHttpClient } from './http.js';
import type { Origin } from './report.js';

/** The hosts it may reach, how long, and a signal that ends its requests. A connector fits as it is. */
interface Reach {
  readonly allowedHosts: readonly string[];
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal;
}

/** What a connector may use to sign in, refresh or revoke: requests without the grant, to the hosts it declared. */
export function signInContext(
  env: Environment,
  origin: Origin,
  { allowedHosts, timeoutMs, signal = new AbortController().signal }: Reach,
): AuthContext {
  const { clock, logger } = env;
  return { http: createHttpClient({ env, origin, allowedHosts, timeoutMs, signal }), clock, logger, signal };
}
