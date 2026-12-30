import { describe, expect, test } from 'vitest';
import { ConnectionData, LimitRule } from '../../../src/model/connection.js';
import { Capabilities, page, SearchQuery } from '../../../src/model/operations.js';
import { RemoteId } from '../../../src/model/primitives.js';
import { err, ok } from '../../../src/model/result.js';

const connection = {
  tenant: { tenantId: 't-1', attributes: {} },
  authorizationId: 'a'.repeat(22),
  revision: 0,
  credentials: { kind: 'api_key', apiKey: 'test', attributes: {} },
};

describe('saved connection', () => {
  test('is the same after a round trip through JSON', () => {
    expect(ConnectionData.parse(JSON.parse(JSON.stringify(connection)))).toEqual(connection);
  });

  test('is refused when it holds something Gimble does not know', () => {
    expect(ConnectionData.safeParse({ ...connection, format: 2 }).success).toBe(false);
  });
});

describe('limit rule', () => {
  test('only a rate has a window', () => {
    const rule = { scope: 'tenant', limit: 100, windowMs: 1000 };

    expect(LimitRule.safeParse({ kind: 'rate', ...rule }).success).toBe(true);
    expect(LimitRule.safeParse({ kind: 'concurrency', ...rule }).success).toBe(false);
  });
});

describe('queries and pages', () => {
  test('a page holds checked items', () => {
    const ids = page(RemoteId);

    expect(ids.parse({ items: ['1'], nextCursor: 'n' })).toEqual({ items: ['1'], nextCursor: 'n' });
    expect(ids.safeParse({ items: [''] }).success).toBe(false);
  });

  test('a search page has at most 200 records', () => {
    const query = { field: 'email', value: 'pat@example.com' };

    expect(SearchQuery.safeParse({ ...query, pageSize: 200 }).success).toBe(true);
    expect(SearchQuery.safeParse({ ...query, pageSize: 201 }).success).toBe(false);
  });

  test('capabilities may leave out objects, and refuse ones that do not exist', () => {
    expect(Capabilities.parse({ objects: {} })).toEqual({ objects: {} });
    expect(Capabilities.safeParse({ objects: { ticket: {} } }).success).toBe(false);
  });
});

describe('result', () => {
  test('carries a value or an error', () => {
    const error = { code: 'timeout', message: 'No answer.', retryable: true, reference: 'r' } as const;

    expect(ok(5)).toEqual({ ok: true, value: 5 });
    expect(err(error)).toEqual({ ok: false, error });
  });
});
