import { ClassifiedError, type Failure, type Outcome } from '../contract/outcome.js';
import type { CrmError, ErrorCode } from '../model/errors.js';
import type { Result } from '../model/result.js';
import type { Environment } from './environment.js';

/** Where a failure happened, for the operator. */
export interface Origin {
  /** The name of the connector. */
  readonly connector: string;
  readonly version: string;
  readonly connectionId?: string;
}

/** Where the connector is asked for something. */
export interface Site {
  readonly env: Environment;
  readonly origin: Origin;
  readonly operation: string;
}

/** The level of each code that is not a warning. A bug is an error; an everyday answer only helps when debugging. */
const levels: Partial<Record<ErrorCode, 'debug' | 'error'>> = {
  internal: 'error',
  response_invalid: 'error',
  validation_failed: 'debug',
  unsupported: 'debug',
  not_found: 'debug',
  aborted: 'debug',
};

/** Tells the operator about a failure, and returns the half the application may see, with its reference. */
export function report(
  { env, origin, operation }: Site,
  failure: Failure,
  vendorStatus?: number,
): ClassifiedError & { readonly reference: string } {
  // The schema drops everything a connector put on the error that is not part of it.
  const { reference: reported, ...error } = ClassifiedError.parse(failure.error);
  if (reported !== undefined) return { ...error, reference: reported };
  const reference = env.random.id();
  const { code, message } = failure.diagnostic ?? {};
  env.logger[levels[error.code] ?? 'warn']('call_failed', {
    reference,
    ...origin,
    operation,
    errorCode: error.code,
    ...(vendorStatus === undefined ? {} : { vendorStatus }),
    ...(code === undefined ? {} : { vendorCode: code }),
    ...(message === undefined ? {} : { vendorMessage: message }),
  });
  return { ...error, reference };
}

/** The error the application gets for a failure. */
export function finishFailure(site: Site, failure: Failure): { readonly ok: false; readonly error: CrmError } {
  const { origin, operation } = site;
  const error: CrmError = {
    ...report(site, failure),
    operation,
    ...(origin.connectionId === undefined ? {} : { connectionId: origin.connectionId }),
  };
  return { ok: false, error };
}

/** Turns the outcome of a call into the result the application gets. */
export function finish<T>(site: Site, outcome: Outcome<T>): Result<T> {
  return outcome.ok ? outcome : finishFailure(site, outcome);
}
