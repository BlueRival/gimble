export interface Clock {
  /** Milliseconds since 1970 in UTC. */
  now: () => number;
  /** Resolves after `ms`, or at once when `signal` aborts. It never rejects. */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export type LogFields = Readonly<Record<string, string | number | boolean>>;

/**
 * Receives events with stable snake_case names. It never receives credentials. The event `call_failed` has what the CRM
 * said in `vendorMessage`, which can hold data of the customer.
 */
export interface Logger {
  debug: (event: string, fields: LogFields) => void;
  info: (event: string, fields: LogFields) => void;
  warn: (event: string, fields: LogFields) => void;
  error: (event: string, fields: LogFields) => void;
}

/** One limit to respect. Requests with the same `key` count together. */
export type Limit =
  | { readonly key: string; readonly kind: 'rate'; readonly limit: number; readonly windowMs: number }
  | { readonly key: string; readonly kind: 'concurrency'; readonly limit: number };

/** Holds requests back so that they stay within the limits of the CRM. */
export interface Limiter {
  /**
   * Waits until every limit has room, takes a place in each, and returns the function that gives the concurrency
   * places back. When `signal` aborts first it takes nothing and returns undefined.
   */
  acquire: (limits: readonly Limit[], signal: AbortSignal) => Promise<(() => void) | undefined>;
}
