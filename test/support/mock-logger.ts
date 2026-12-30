import type { LogFields, Logger } from '../../src/contract/services.js';

export interface Logged {
  readonly level: keyof Logger;
  readonly event: string;
  readonly fields: LogFields;
}

/** A log that keeps what it is told. `failures` are the calls that failed, the way an operator reads them. */
export function mockLogger() {
  const logged: Logged[] = [];
  const at = (level: keyof Logger) => (event: string, fields: LogFields) => {
    logged.push({ level, event, fields });
  };
  const logger: Logger = { debug: at('debug'), info: at('info'), warn: at('warn'), error: at('error') };
  const of = (event: string) => logged.filter((entry) => entry.event === event).map(({ fields }) => fields);
  return { logger, logged, of, failures: () => of('call_failed') };
}
