import { describe, expect, it, vi } from 'vitest';
import type { ConnectorField } from '../../../src/contract/connector.js';
import { fail, type Outcome } from '../../../src/contract/outcome.js';
import type { FieldDefinition } from '../../../src/model/fields.js';
import type { Page } from '../../../src/model/operations.js';
import type { CrmError } from '../../../src/model/errors.js';
import { deal, pipeline } from '../../samples/deals.js';
import { field, features } from '../../samples/features.js';
import { definition } from '../../samples/fields.js';
import { type Deals, handlers } from '../../support/deal-handlers.js';
import { openCrm } from '../../support/open-crm.js';

const tiered = (tier: string) => deal({ customFields: { [tier]: { type: 'text', value: 'Gold' } } });
const everything = features({
  fields: { name: field({ clearable: false }), pipelineId: field(), stageId: field(), ownerId: field() },
});

const stage = (id: string, outcome: string, status = 'active') => ({ id, name: id, order: 0, outcome, status });
const items = [
  pipeline(),
  pipeline({ id: 'p-2', stages: [stage('s-2', 'lost'), stage('s-3', 'open', 'archived'), stage('s-4', 'open')] }),
  pipeline({ id: 'p-3', stages: [stage('s-5', 'won')] }),
];

async function setUp(changes: Partial<Deals> = {}) {
  const deals = handlers();
  const list = vi.fn(async (): Promise<Outcome<Page<ConnectorField>>> => ({
    ok: true,
    value: { items: [definition()] },
  }));
  const settings = async () => ({ ok: true as const, value: {} });
  const pipelines = async () => ({ ok: true as const, value: { items } });
  const objects = { deal: { ...deals, ...changes }, pipeline: { list: pipelines } };
  const version = { features: { deal: everything, pipeline: features() }, fields: { list, settings } };
  return { ...openCrm({ objects, version }), deals, definitions: list };
}

/** The places in the input that a refused call names, each of them once. */
const paths = (result: { readonly ok: true } | { readonly ok: false; readonly error: CrmError }) =>
  result.ok ? undefined : [...new Set(result.error.issues?.map(({ path }) => path))];

it('a call refuses input that is wrong, names what is wrong in it, and asks the connector nothing', async () => {
  const { crm, deals } = await setUp();
  expect(paths(await crm.deals.list({ pageSize: 0 }))).toEqual(['pageSize']);
  expect(paths(await crm.deals.list({ cursor: 'made-up' }))).toEqual(['cursor']);
  expect(paths(await crm.deals.get('d-1', { fields: [''] }))).toEqual(['fields.0']);
  expect(paths(await crm.deals.update('d-1', { name: 'Roof' }, { expectedVersion: '' }))).toEqual(['expectedVersion']);
  for (const asked of [deals.list, deals.get, deals.update]) expect(asked).not.toHaveBeenCalled();
});

describe('a call', () => {
  it('passes the input of every read to the connector and gives its answer', async () => {
    const { crm, deals } = await setUp();
    const since = '2025-12-31T00:00:00Z';
    expect(await crm.deals.list({ pageSize: 5 })).toEqual({ ok: true, value: { items: [deal()] } });
    expect(await crm.deals.get('d-1')).toEqual({ ok: true, value: deal() });
    expect(await crm.deals.search({ field: 'name', value: 'roof' })).toEqual({ ok: true, value: { items: [deal()] } });
    expect(await crm.deals.listDeleted({ since })).toMatchObject({ ok: true, value: { items: [{ id: 'd-9' }] } });
    expect(deals.list.mock.calls[0]?.[1]).toEqual({ pageSize: 5 });
    expect(deals.get.mock.calls[0]?.slice(1)).toEqual(['d-1', {}]);
    expect(deals.search.mock.calls[0]?.[1]).toEqual({ field: 'name', value: 'roof' });
    expect(deals.listDeleted.mock.calls[0]?.[1]).toEqual({ since });
  });

  it('passes the input of every write to the connector and gives its answer', async () => {
    const { crm, deals } = await setUp();
    expect(await crm.deals.create({ name: 'New roof' })).toEqual({ ok: true, value: deal() });
    const updated = await crm.deals.update('d-1', { name: 'Roof' }, { clear: ['ownerId'] });
    expect(updated).toEqual({ ok: true, value: deal() });
    expect(await crm.deals.delete('d-1', { expectedVersion: '3' })).toEqual({ ok: true, value: undefined });
    expect(deals.create.mock.calls[0]?.[1]).toEqual({ name: 'New roof' });
    expect(deals.update.mock.calls[0]?.slice(1)).toEqual([
      'd-1',
      { changes: { name: 'Roof' }, options: { clear: ['ownerId'] } },
    ]);
    expect(deals.delete.mock.calls[0]?.slice(1)).toEqual(['d-1', { expectedVersion: '3' }]);
  });

  it('refuses what the connection does not support, whatever the input is', async () => {
    const { crm, definitions } = await setUp();
    const refused = await crm.contacts.get('');
    const error = { code: 'unsupported', operation: 'contact.get', connectionId: 'c-7' };
    expect(refused).toMatchObject({ ok: false, error });
    expect(definitions).not.toHaveBeenCalled();
  });

  it('refuses input that is not valid before it looks anything up', async () => {
    const { crm, deals, definitions } = await setUp();
    const refused = [
      await crm.deals.get(''),
      await crm.deals.list({ pageSize: 0 }),
      await crm.deals.create({ name: 'a', stageId: '' }),
      await crm.deals.update('', { name: 'a' }),
      await crm.deals.update('d-1', { stageId: '' }),
      await crm.deals.update('d-1', { name: 'a' }, { expectedVersion: '' }),
      await crm.deals.delete(''),
      await crm.deals.delete('d-1', { expectedVersion: '' }),
      await crm.deals.search({ field: 'name', value: '' }),
      await crm.deals.listDeleted({ since: 'yesterday' }),
    ];
    expect(refused.map(paths)).toEqual([
      ['id'],
      ['pageSize'],
      ['stageId'],
      ['id'],
      ['stageId'],
      ['expectedVersion'],
      ['id'],
      ['expectedVersion'],
      ['value'],
      ['since'],
    ]);
    expect(definitions).not.toHaveBeenCalled();
    expect(deals.get).not.toHaveBeenCalled();
  });

  it('refuses custom fields, requested fields, pipelines and stages that the tenant does not have', async () => {
    const { crm, deals } = await setUp();
    const customFields = { color: { type: 'text', value: 'red' } } as const;
    const refused = [
      await crm.deals.create({ name: 'a', customFields }),
      await crm.deals.update('d-1', { customFields }),
      await crm.deals.list({ fields: ['tier', 'color'] }),
      await crm.deals.get('d-1', { fields: ['color'] }),
      await crm.deals.create({ name: 'a', pipelineId: 'p-9', stageId: 's-1' }),
      await crm.deals.update('d-1', { stageId: 's-9' }),
    ];
    expect(refused.map(paths)).toEqual([
      ['customFields.color'],
      ['customFields.color'],
      ['fields.1'],
      ['fields.0'],
      ['pipelineId'],
      ['stageId'],
    ]);
    for (const mock of [deals.create, deals.update, deals.list, deals.get]) expect(mock).not.toHaveBeenCalled();
  });

  it('updates only custom fields when no unified field can be updated, while the tenant has one to write', async () => {
    const createOnly = features({ fields: { name: field({ writable: 'create_only', clearable: false }) } });
    const open = async (readOnly: boolean) => {
      const deals = handlers();
      const list = async () => ({ ok: true as const, value: { items: [definition({ readOnly })] } });
      const version = {
        features: { deal: createOnly },
        fields: { list, settings: async () => ({ ok: true as const, value: {} }) },
      };
      return { ...openCrm({ objects: { deal: deals }, version }), deals };
    };
    const customFields = { tier: { type: 'text', value: 'Gold' } } as const;
    const writable = await open(false);
    expect(await writable.crm.deals.update('d-1', { customFields })).toEqual({ ok: true, value: deal() });
    expect(writable.deals.update.mock.calls[0]?.slice(1)).toEqual(['d-1', { changes: { customFields }, options: {} }]);
    const readOnly = await open(true);
    expect(await readOnly.crm.deals.update('d-1', { customFields })).toMatchObject({ error: { code: 'unsupported' } });
    expect(readOnly.deals.update).not.toHaveBeenCalled();
  });

  it('refuses what the plan of the tenant does not allow', async () => {
    const objects = { deal: handlers() };
    const narrow = async () => ({ ok: true as const, value: { deal: features({ searchFields: [] }) } });
    const { crm } = openCrm({ objects, version: { features: { deal: everything }, narrow } });
    expect(await crm.deals.search({ field: 'name', value: 'a' })).toMatchObject({ error: { code: 'unsupported' } });
    expect(objects.deal.search).not.toHaveBeenCalled();
  });

  it('refuses an object that the plan of the tenant leaves out', async () => {
    const objects = { deal: handlers() };
    const narrow = async () => ({ ok: true as const, value: {} });
    const { crm } = openCrm({ objects, version: { features: { deal: everything }, narrow } });
    expect(await crm.deals.get('d-1')).toMatchObject({ error: { code: 'unsupported' } });
    expect(objects.deal.get).not.toHaveBeenCalled();
  });

  it('refuses a list of deleted records from before the window of the connection', async () => {
    const objects = { deal: handlers() };
    const version = { features: { deal: features({ deletedWindowDays: 30 }) } };
    const { crm, clock } = openCrm({ objects, version });
    const daysAgo = (days: number) => new Date(clock.now() - days * 86_400_000).toISOString();
    expect((await crm.deals.listDeleted({ since: daysAgo(30) })).ok).toBe(true);
    expect(await crm.deals.listDeleted({ since: daysAgo(31) })).toMatchObject({ error: { code: 'unsupported' } });
    expect(objects.deal.listDeleted).toHaveBeenCalledOnce();
  });

  it('sends nothing when it cannot be found out what the tenant has', async () => {
    const objects = { deal: handlers() };
    const narrow = async () => fail('permission_denied', 'The user may not see this.');
    const { crm } = openCrm({ objects, version: { features: { deal: everything }, narrow } });
    expect(await crm.deals.get('d-1')).toMatchObject({ error: { code: 'permission_denied', operation: 'deal.get' } });
    expect(objects.deal.get).not.toHaveBeenCalled();
  });

  it('gives and takes plain text for a custom field that the CRM keeps as HTML, and tells no one', async () => {
    const kept = deal({ customFields: { story: { type: 'textarea', value: '<p>a &lt; b</p>' } } });
    const answer = async () => ({ ok: true as const, value: kept });
    const { crm, deals, definitions } = await setUp({ get: answer });
    const story = definition({ key: 'story', type: 'textarea' });
    definitions.mockResolvedValue({ ok: true, value: { items: [{ ...story, html: true }] } });
    const text = (value: string) => ({ customFields: { story: { type: 'textarea' as const, value } } });
    expect(await crm.deals.get('d-1')).toEqual({ ok: true, value: deal(text('a < b')) });
    await crm.deals.create({ name: 'New roof', ...text('a < b') });
    await crm.deals.update('d-1', text('c & d'));
    expect(deals.create.mock.calls[0]?.[1]).toEqual({ name: 'New roof', ...text('a &lt; b') });
    expect(deals.update.mock.calls[0]?.[2]).toEqual({ changes: text('c &amp; d'), options: {} });
    expect(await crm.fields.list('deal')).toEqual({ ok: true, value: [story] });
  });

  it('gives only the custom fields that were asked for', async () => {
    const record = tiered('tier');
    const { crm } = await setUp({
      get: async () => ({ ok: true, value: record }),
      list: async () => ({ ok: true, value: { items: [record] } }),
    });
    expect(await crm.deals.get('d-1')).toEqual({ ok: true, value: record });
    expect(await crm.deals.get('d-1', { fields: [] })).toEqual({ ok: true, value: deal() });
    expect(await crm.deals.list({ fields: ['tier'] })).toEqual({ ok: true, value: { items: [record] } });
    expect(await crm.deals.list({ fields: [] })).toEqual({ ok: true, value: { items: [deal()] } });
  });

  it('refuses a record from the connector that does not fit the definitions', async () => {
    const list = async () => ({ ok: true as const, value: { items: [deal(), tiered('color')] } });
    const deals = { ...handlers(), list };
    const { crm, log } = openCrm({ objects: { deal: deals } });
    expect(await crm.deals.list()).toMatchObject({ ok: false, error: { code: 'response_invalid' } });
    expect(log.failures()).toHaveLength(1);
    expect(log.failures()[0]?.['vendorMessage']).toContain('items.1.customFields.color');
  });

  it('does not invite the caller to repeat a write that was done', async () => {
    const gone = fail('unavailable', 'Try again later.', { retryable: true });
    const settings = async () => ({ ok: true as const, value: {} });
    const open = () => {
      const list = vi.fn(async (): Promise<Outcome<Page<FieldDefinition>>> => gone);
      list.mockResolvedValueOnce({ ok: true, value: { items: [definition()] } });
      const answer = async () => ({ ok: true as const, value: tiered('color') });
      const deals = { ...handlers(), get: answer, create: answer };
      return openCrm({ objects: { deal: deals }, version: { fields: { list, settings } } });
    };
    const reading = open().crm;
    await reading.fields.list('deal');
    expect(await reading.deals.get('d-1')).toMatchObject({ error: { code: 'unavailable', retryable: true } });
    const writing = open().crm;
    const written = await writing.deals.create({ name: 'a' });
    expect(written).toMatchObject({ error: { code: 'response_invalid', retryable: false } });
  });

  it('looks the definitions up again after the CRM refused a custom field', async () => {
    const issues = [{ path: 'customFields.tier', message: 'This field is gone.' }];
    const create = async () => fail('validation_failed', 'The CRM refused a field.', { issues });
    const { crm, definitions } = await setUp({ create });
    const input = { name: 'a', customFields: { tier: { type: 'text', value: 'Gold' } } } as const;
    expect(paths(await crm.deals.create(input))).toEqual(['customFields.tier']);
    await crm.deals.create(input);
    expect(definitions).toHaveBeenCalledTimes(2);
  });
});

describe('a list', () => {
  const twoPages: Deals['list'] = async (_ctx, { cursor }) =>
    cursor === undefined
      ? { ok: true, value: { items: [deal()], nextCursor: 'page 2' } }
      : { ok: true, value: { items: [deal({ id: cursor })] } };

  it('gives every record of every page', async () => {
    const list = vi.fn(twoPages);
    const { crm } = await setUp({ list });
    const ids: string[] = [];
    for await (const one of crm.deals.all({ pageSize: 1 })) ids.push(one.ok ? one.value.id : one.error.code);
    expect(ids).toEqual(['d-1', 'page 2']);
    expect(list.mock.calls.map(([, query]) => query)).toEqual([{ pageSize: 1 }, { pageSize: 1, cursor: 'page 2' }]);
  });

  it('ends with an error when the pages never end', async () => {
    const { crm } = await setUp({ list: async () => ({ ok: true, value: { items: [], nextCursor: 'same' } }) });
    const results = [];
    for await (const one of crm.deals.all()) results.push(one);
    expect(results).toMatchObject([{ ok: false, error: { code: 'internal', operation: 'deal.list' } }]);
  });

  it('refuses a cursor of another operation', async () => {
    const { crm } = await setUp({ list: twoPages });
    const first = await crm.deals.list();
    const cursor = first.ok ? (first.value.nextCursor ?? '') : '';
    expect(paths(await crm.deals.search({ field: 'name', value: 'a', cursor }))).toEqual(['cursor']);
    expect(paths(await crm.deals.listDeleted({ since: '2025-12-31T00:00:00Z', cursor }))).toEqual(['cursor']);
  });
});

describe('an update that names a pipeline', () => {
  it.each([
    ['keeps its stage in the pipeline it is in', 'p-1', { name: 'b' }],
    ['goes to the first open stage of another one', 'p-2', { name: 'b', pipelineId: 'p-2', stageId: 's-4' }],
  ])('a deal whose update names a pipeline and no stage %s', async (_, pipelineId, changes) => {
    const { crm, deals } = await setUp();
    expect(await crm.deals.update('d-1', { name: 'b', pipelineId })).toMatchObject({ ok: true });
    expect(deals.update.mock.calls[0]?.slice(1)).toEqual(['d-1', { changes, options: {} }]);
  });

  it('sends no update when the pipeline has no open stage, or when the deal cannot be read', async () => {
    const { crm, deals } = await setUp();
    expect(paths(await crm.deals.update('d-1', { pipelineId: 'p-3' }))).toEqual(['stageId']);
    deals.get.mockResolvedValue(fail('not_found', 'No such deal.'));
    expect(await crm.deals.update('d-1', { pipelineId: 'p-2' })).toMatchObject({ error: { code: 'not_found' } });
    expect(deals.update).not.toHaveBeenCalled();
  });

  it('gives the deal as it is when that leaves nothing to change', async () => {
    const { crm, deals } = await setUp();
    expect(await crm.deals.update('d-1', { pipelineId: 'p-1' })).toEqual({ ok: true, value: deal() });
    expect(deals.update).not.toHaveBeenCalled();
  });

  it('sends the pipeline alone when the connection cannot read a deal', async () => {
    const deals = handlers();
    const { get: _, ...writeOnly } = deals;
    const settings = async () => ({ ok: true as const, value: {} });
    const version = {
      features: { deal: everything },
      fields: { list: async () => ({ ok: true as const, value: { items: [] } }), settings },
    };
    const other = openCrm({ objects: { deal: writeOnly }, version });
    expect(await other.crm.deals.update('d-1', { pipelineId: 'p-2' })).toMatchObject({ ok: true });
    expect(deals.update.mock.calls[0]?.[2]).toEqual({ changes: { pipelineId: 'p-2' }, options: {} });
    // A connection that can read deals and lists no pipelines has no first stage to name.
    const reading = openCrm({ objects: { deal: deals }, version });
    await reading.crm.deals.update('d-1', { pipelineId: 'p-2' });
    expect(deals.update.mock.calls[1]?.[2]).toEqual({ changes: { pipelineId: 'p-2' }, options: {} });
  });

  it('does not read the deal when an update names its stage', async () => {
    const { crm, deals } = await setUp();
    await crm.deals.update('d-1', { pipelineId: 'p-1', stageId: 's-1' });
    expect(deals.get).not.toHaveBeenCalled();
  });
});
