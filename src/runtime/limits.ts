import type { CrmConnector } from '../contract/connector.js';
import type { Limit } from '../contract/services.js';
import type { ConnectionData, LimitRule } from '../model/connection.js';

function scopeId({ scope }: LimitRule, { tenant, authorizationId }: ConnectionData): string {
  switch (scope) {
    case 'tenant':
      return tenant.tenantId;
    case 'grant':
      return authorizationId;
    case 'app':
      return '';
    default:
      return scope satisfies never;
  }
}

function toLimit({ name }: Pick<CrmConnector, 'name'>, rule: LimitRule, connection: ConnectionData): readonly Limit[] {
  const owner = [name, rule.scope, scopeId(rule, connection), rule.operations ?? []];
  switch (rule.kind) {
    case 'rate': {
      const { limit, windowMs } = rule;
      return [{ key: JSON.stringify([...owner, 'rate', windowMs]), kind: 'rate', limit, windowMs }];
    }
    case 'concurrency':
      return [{ key: JSON.stringify([...owner, 'concurrency']), kind: 'concurrency', limit: rule.limit }];
    case 'daily_quota':
      // Not waited for: the CRM says when it is used up.
      return [];
    default:
      return rule satisfies never;
  }
}

/** The limits that one request of this connection has to respect. */
export function limitsFor(
  connector: Pick<CrmConnector, 'name' | 'limits'>,
  connection: ConnectionData,
  operation: string,
): readonly Limit[] {
  const { kind } = connection.credentials;
  return connector.limits
    .filter(({ operations }) => operations === undefined || operations.includes(operation))
    .filter(({ credentialKinds }) => credentialKinds === undefined || credentialKinds.includes(kind))
    .flatMap((rule) => toLimit(connector, rule, connection));
}
