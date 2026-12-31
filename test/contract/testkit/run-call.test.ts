import { SignedIn } from '@gimble/core/connector';
import type { Crm, ObjectType, Operation } from '@gimble/core';
import type { CallContext, JsonObject, LeadHandler, ObjectHandler } from '@gimble/core/connector';
import { beforeAll, describe, expect, test } from 'vitest';
import { openCrm } from '../../../src/testkit/open-crm.js';
import { replayClock } from '../../../src/testkit/replay-clock.js';
import { runCall } from '../../../src/testkit/run-call.js';
import {
  apply,
  organizationFeatures,
  failed,
  features,
  mockConnector,
  mockVersion,
  oauth,
} from '../../testkit/mock-connector.js';

/** What each handler received, without its context. */
type Arg = string | object;
const received: (readonly Arg[])[] = [];
const record =
  (operation: string) =>
  async (_ctx: CallContext, ...args: readonly Arg[]) => {
    received.push([operation, ...args]);
    return failed();
  };
const handler = {
  list: record('list'),
  get: record('get'),
  create: record('create'),
  update: record('update'),
  delete: record('delete'),
  search: record('search'),
  listDeleted: record('listDeleted'),
} satisfies ObjectHandler<never, never, never>;
const lead = { ...handler, convert: record('convert') } satisfies LeadHandler;
const signedIn = SignedIn.parse({
  credentials: { kind: 'oauth', accessToken: 'a-1', attributes: {} },
  tenant: { tenantId: 't-1', attributes: {} },
});
const connector = mockConnector({
  auth: {
    apply,
    oauth: { ...oauth, exchange: async () => ({ ok: true, value: signedIn }) },
  },
  versions: {
    v1: mockVersion({
      features: { organization: organizationFeatures(), lead: features({ fields: {} }) },
      objects: { organization: handler, lead },
    }),
  },
});

let crm: Crm;
beforeAll(async () => {
  const opened = await openCrm({
    connector,
    method: 'oauth',
    signIn: { source: 'test', responses: [] },
    fetch: () => Promise.reject(new Error('No request is expected.')),
    clock: replayClock(() => false),
  });
  if (!opened.ok) throw new Error(opened.message);
  crm = opened.crm;
});

const since = '2026-01-01T00:00:00Z';
interface Case {
  readonly objectType: ObjectType;
  readonly operation: Operation;
  readonly input: JsonObject;
  readonly got: readonly Arg[];
}
const changes = { name: 'B' };
const convert = { contact: { mode: 'create' }, organization: { mode: 'none' } };
const cases: readonly Case[] = [
  { objectType: 'organization', operation: 'list', input: { pageSize: 5 }, got: ['list', { pageSize: 5 }] },
  { objectType: 'organization', operation: 'get', input: { id: 'c-1' }, got: ['get', 'c-1', {}] },
  { objectType: 'organization', operation: 'create', input: changes, got: ['create', changes] },
  {
    objectType: 'organization',
    operation: 'update',
    input: { id: 'c-1', changes },
    got: ['update', 'c-1', { changes, options: {} }],
  },
  { objectType: 'organization', operation: 'delete', input: { id: 'c-1' }, got: ['delete', 'c-1', {}] },
  {
    objectType: 'organization',
    operation: 'search',
    input: { field: 'name', value: 'Ex' },
    got: ['search', { field: 'name', value: 'Ex' }],
  },
  { objectType: 'organization', operation: 'list_deleted', input: { since }, got: ['listDeleted', { since }] },
  { objectType: 'lead', operation: 'convert', input: { id: 'l-1', input: convert }, got: ['convert', 'l-1', convert] },
];

describe('runCall', () => {
  test.each(cases)('gives the input of $objectType $operation to the Crm method', async ({ got, ...call }) => {
    received.length = 0;
    expect(await runCall(crm, call)).toMatchObject({ ok: false });
    expect(received).toEqual([got]);
  });

  test('refuses convert on an object other than leads', async () => {
    expect(await runCall(crm, { objectType: 'organization', operation: 'convert' })).toBe(
      'convert is an operation of leads only.',
    );
  });
});
