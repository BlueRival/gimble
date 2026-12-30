import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import type { Classifier, HttpRequest } from '../../../src/contract/http.js';
import { fail, type Outcome } from '../../../src/contract/outcome.js';
import type { Credentials } from '../../../src/model/connection.js';
import { createEnvironment } from '../../../src/runtime/environment.js';
import { type Access, createHttpClient } from '../../../src/runtime/http.js';
import { createLimiter } from '../../../src/runtime/limiter.js';
import { gaveUp } from '../../../src/runtime/retry.js';
import { mockLogger } from '../../support/mock-logger.js';
import { fakeClock } from '@gimble/core/testkit';
import { json, mockFetch, type Sent } from '@gimble/core/testkit';

const classify: Classifier = ({ status, headers }) => {
  if (status < 300) return { kind: 'ok' };
  const refused = { diagnostic: { code: `E${status}`, message: 'Vendor words' } };
  if (status === 401) return { kind: 'error', ...fail('auth_required', 'The sign-in is not valid.'), ...refused };
  if (status === 404) return { kind: 'error', ...fail('not_found', 'There is no such record.'), ...refused };
  const after = headers['retry-after'];
  return { kind: 'retry', reason: 'rate_limited', ...(after && { afterMs: Number(after) * 1000 }), ...refused };
};

const list: HttpRequest = {
  method: 'GET',
  url: 'https://api.example.com/deals',
  operation: 'deal.list',
  retrySafe: true,
  auth: 'grant',
};
const create: HttpRequest = { ...list, method: 'POST', operation: 'deal.create', retrySafe: false };

const token = (accessToken: string): Credentials => ({ kind: 'oauth', accessToken, attributes: {} });

function setUp(answer: Parameters<typeof mockFetch>[0], access: Partial<Access> = {}) {
  const clock = fakeClock();
  const network = mockFetch(answer);
  const log = mockLogger();
  const closing = new AbortController();
  const http = createHttpClient({
    env: {
      ...createEnvironment({ clock, fetch: network.fetch, logger: log.logger }),
      random: { id: () => 'reference-1', uuid: () => 'uuid-1', fraction: () => 0.5 },
    },
    origin: { connector: 'acme-crm', version: 'v2', connectionId: 'c-1' },
    allowedHosts: ['api.example.com'],
    signal: closing.signal,
    access: {
      current: async () => ({ ok: true, value: token('access-0') }),
      renew: async () => ({ ok: true, value: token('access-1') }),
      apply: (credentials) => ({
        headers: { authorization: `Bearer ${credentials.kind === 'oauth' ? credentials.accessToken : ''}` },
      }),
      limiter: createLimiter({ clock }),
      limits: () => [],
      ...access,
    },
  });
  return { http, clock, sent: network.sent, failures: log.failures, logged: log.of, closing };
}

describe('sending', () => {
  test('nothing is sent when there are no credentials that work', async () => {
    const refusal = fail('auth_required', 'The sign-in has ended.');
    const { http, sent } = setUp(() => json(200, {}), { current: async () => refusal });
    expect(await http.text(list, classify)).toMatchObject({ error: { code: 'auth_required' } });
    expect(sent).toEqual([]);
  });

  test('what the CRM says about a quota goes to the log of the operator', async () => {
    const { http, logged } = setUp(() => json(200, {}));
    const reading = () => ({ kind: 'ok', quota: { rule: 'daily_quota', remaining: 12 } }) as const;
    await http.text(list, reading);
    expect(logged('quota_told')).toMatchObject([{ connectionId: 'c-1', rule: 'daily_quota', remaining: 12 }]);
  });

  test('a body is sent as a form or as text of its own type', async () => {
    const { http, sent } = setUp(() => json(200, {}));
    const form = { kind: 'form', value: { grant_type: 'x', scope: 'a b&c' } } as const;
    const text = { kind: 'text', value: 'id\n1', contentType: 'text/csv' } as const;
    for (const body of [form, text]) await http.text({ ...create, body }, classify);
    expect(sent.map(({ body }) => body)).toEqual(['grant_type=x&scope=a+b%26c', 'id\n1']);
    const types = sent.map(({ headers }) => headers.get('content-type'));
    expect(types).toEqual(['application/x-www-form-urlencoded', 'text/csv']);
  });

  test('a request carries its query, body and credentials, and the answer goes through the schema', async () => {
    const { http, sent } = setUp(() => json(200, { id: 7 }));

    const result = await http.json(
      { ...create, query: { a: 'b c' }, body: { kind: 'json', value: { name: 'x' } } },
      z.object({ id: z.number() }),
      classify,
    );

    expect(result).toMatchObject({ ok: true, value: { value: { id: 7 }, response: { status: 200 } } });
    expect(sent[0]).toMatchObject({ method: 'POST', body: '{"name":"x"}', redirect: 'manual' });
    expect(sent[0]?.url.searchParams.get('a')).toBe('b c');
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-0');
    expect(sent[0]?.headers.get('content-type')).toBe('application/json');
  });

  test('credentials win over what the connector set under the same name', async () => {
    const { http, sent } = setUp(() => json(200, {}), {
      apply: () => ({ headers: { 'X-Key': 'real' }, query: { key: 'real' } }),
    });

    await http.text({ ...list, headers: { 'x-key': 'other' }, query: { key: 'other' } }, classify);
    await http.text({ ...list, auth: { kind: 'basic', user: 'pat', password: 'secret' } }, classify);

    expect(sent[0]?.headers.get('x-key')).toBe('real');
    expect(sent[0]?.url.searchParams.getAll('key')).toEqual(['real']);
    expect(sent[1]?.headers.get('authorization')).toBe('Basic cGF0OnNlY3JldA==');
  });

  test('requests keep to the limits', async () => {
    let open = 0;
    let most = 0;
    const answer = async () => {
      most = Math.max(most, ++open);
      await Promise.resolve();
      open -= 1;
      return json(200, {});
    };
    const { http } = setUp(answer, {
      limits: () => [{ key: 'one', kind: 'concurrency', limit: 1 }],
    });

    await Promise.all([1, 2, 3].map(() => http.text(list, classify)));

    expect(most).toBe(1);
  });

  test('an address the connector does not allow is refused and nothing is sent', async () => {
    const { http, sent } = setUp(() => json(200, {}));

    const result = await http.text({ ...list, url: 'https://evil.test/' }, classify);

    expect(result).toMatchObject({ ok: false, error: { code: 'internal' } });
    expect(sent).toHaveLength(0);
  });

  test('an answer of another shape tells the operator where, and the application nothing of it', async () => {
    const { http, failures } = setUp(() => json(200, { vendorField: 'x' }));

    const result = await http.json(list, z.object({ vendorField: z.number() }), classify);

    expect(result).toMatchObject({ ok: false, error: { code: 'response_invalid', reference: 'reference-1' } });
    expect(JSON.stringify(result)).not.toContain('vendorField');
    expect(failures()[0]?.['vendorMessage']).toContain('vendorField');
  });
});

describe('retries', () => {
  test('a read is tried four times with growing delays, and reported once', async () => {
    const { http, clock, sent, failures } = setUp(() => json(429, {}));
    const result = http.text(list, classify);
    for (const delay of [250, 500, 1000]) {
      await clock.whenSleeping(delay);
      clock.advance(delay);
    }

    expect(await result).toMatchObject({ ok: false, error: { code: 'rate_limited', retryable: true } });
    expect(sent).toHaveLength(4);
    expect(failures()).toMatchObject([{ reference: 'reference-1', vendorStatus: 429, vendorCode: 'E429' }]);
  });

  test('the delay the CRM asks for wins, and one that is too long is handed to the application', async () => {
    const { http, clock, sent } = setUp((_, index) => json(429, {}, { 'retry-after': index === 0 ? '7' : '121' }));
    const result = http.text(list, classify);
    await clock.whenSleeping(7000);
    clock.advance(7000);

    expect(await result).toMatchObject({ error: { code: 'rate_limited', retryAfterMs: 121_000 } });
    expect(sent).toHaveLength(2);
  });

  test('a write that gets no answer is not sent again, and the error says it may have been done', async () => {
    const { http, sent, failures } = setUp(() => new Error('socket hang up'));

    const result = await http.text(create, classify);

    expect(result).toMatchObject({ error: { code: 'unavailable', message: expect.stringContaining('may have been') } });
    expect(sent).toHaveLength(1);
    expect(failures()[0]?.['vendorMessage']).toBe('socket hang up');
  });

  test('a create refused for too many requests is sent again, because it did nothing', async () => {
    const { http, clock, sent } = setUp((_, index) =>
      index === 0 ? json(429, {}, { 'retry-after': '3' }) : json(200, {}),
    );
    const result = http.text(create, classify);
    await clock.whenSleeping(3000);
    clock.advance(3000);

    expect(await result).toMatchObject({ ok: true });
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'POST']);
  });

  test('a read that gets no answer says nothing about a change', () => {
    const { error } = gaveUp({ kind: 'retry', reason: 'unavailable' }, true);
    expect(error.message).not.toContain('change');
  });

  test('an attempt that takes too long is stopped', async () => {
    const { http, clock } = setUp(() => 'never');
    const result = http.text({ ...create, timeoutMs: 900 }, classify);
    await clock.whenSleeping(900);
    clock.advance(900);

    expect(await result).toMatchObject({ error: { code: 'timeout' } });
  });
});

describe('refused credentials', () => {
  test('new credentials are fetched once and the request is sent again, also when it is a write', async () => {
    let held = 'access-0';
    const answer = ({ headers }: Sent) => json(headers.get('authorization') === 'Bearer access-1' ? 200 : 401, {});
    const { http, sent } = setUp(answer, {
      current: async () => ({ ok: true, value: token(held) }),
      renew: async () => ({ ok: true, value: token((held = 'access-1')) }),
    });

    expect((await http.text(create, classify)).ok).toBe(true);
    expect(sent).toHaveLength(2);
  });

  test('a body that holds the token is written again with the new one', async () => {
    let held = 'access-0';
    const { http, sent } = setUp(({ body }) => json(body === '<id>access-1</id>' ? 200 : 401, {}), {
      current: async () => ({ ok: true, value: token(held) }),
      renew: async () => ({ ok: true, value: token((held = 'access-1')) }),
    });
    const value = (credentials: Credentials) =>
      `<id>${credentials.kind === 'oauth' ? credentials.accessToken : ''}</id>`;

    const got = await http.text({ ...create, body: { kind: 'signed', value, contentType: 'text/xml' } }, classify);

    expect(got.ok).toBe(true);
    expect(sent.map(({ body }) => body)).toEqual(['<id>access-0</id>', '<id>access-1</id>']);
    expect(sent[0]?.headers.get('content-type')).toBe('text/xml');
  });

  test('a body that holds the token goes nowhere on a request without the grant', async () => {
    const { http, sent } = setUp(() => json(200, {}));
    const body = { kind: 'signed', value: () => 'x', contentType: 'text/xml' } as const;
    expect(await http.text({ ...create, auth: 'none', body }, classify)).toMatchObject({ error: { code: 'internal' } });
    expect(sent).toEqual([]);
  });

  test('when the new credentials are refused too, the request ends', async () => {
    const { http, clock, sent } = setUp((_, index) => json(index === 1 ? 429 : 401, {}));
    const result = http.text(list, classify);
    // The first delay: the request that was refused does not count as an attempt.
    await clock.whenSleeping(250);
    clock.advance(250);

    expect(await result).toMatchObject({ error: { code: 'auth_required' } });
    expect(sent).toHaveLength(3);
  });

  test('when there are no new credentials, the operator still sees what the CRM said', async () => {
    const gone: Outcome<never> = fail('auth_required', 'Sign in again.');
    const { http, failures } = setUp(() => json(401, {}), { renew: async () => gone });

    expect(await http.text(list, classify)).toMatchObject({ error: { message: 'Sign in again.' } });
    expect(failures()).toMatchObject([{ vendorCode: 'E401', vendorStatus: 401 }]);
  });
});

test('closing while a request is on its way, or while waiting for a retry, ends in aborted', async () => {
  const waiting = setUp(() => json(429, {}));
  const retry = waiting.http.text(list, classify);
  await waiting.clock.whenSleeping(250);
  waiting.closing.abort();
  expect(await retry).toMatchObject({ error: { code: 'aborted' } });
  expect(waiting.sent).toHaveLength(1);

  const { http, clock, closing } = setUp(() => 'never');
  const request = http.text(create, classify);
  await clock.whenSleeping(30_000);
  closing.abort();
  expect(await request).toMatchObject({ error: { code: 'aborted' } });
});
