import { expect, it, vi } from 'vitest';
import type { ConnectorVersion } from '../../../src/contract/connector.js';
import { deal } from '../../samples/deals.js';
import { features } from '../../samples/features.js';
import type { Deals } from '../../support/deal-handlers.js';
import { mockVersion } from '../../support/mock-connector.js';
import { openCrm } from '../../support/open-crm.js';

/** A version whose list of deals has three pages. */
function paged() {
  const following: Readonly<Record<string, string>> = { first: 'second', second: 'third' };
  const list = vi.fn<Deals['list']>(async (_ctx, { cursor = 'first' }) => {
    const nextCursor = following[cursor];
    return { ok: true, value: { items: [deal()], ...(nextCursor === undefined ? {} : { nextCursor }) } };
  });
  return { list, version: mockVersion({ features: { deal: features() }, objects: { deal: { list } } }) };
}

const on = (versionName: string, versions: Readonly<Record<string, ConnectorVersion>>) =>
  openCrm({ versions, versionName });

const cursorOf = async ({ crm }: ReturnType<typeof on>, cursor?: string) => {
  const listed = await crm.deals.list(cursor === undefined ? {} : { cursor });
  return listed.ok ? (listed.value.nextCursor ?? '') : listed.error.code;
};

it('a list is finished by the version that started it', async () => {
  const [old, current] = [paged(), paged()];
  const versions = { v1: old.version, v2: current.version };
  const started = await cursorOf(on('v1', versions));
  const moved = on('v2', versions);
  const second = await cursorOf(moved, started);
  expect(await cursorOf(moved, second)).toBe('');
  expect(old.list.mock.calls.map(([, query]) => query)).toEqual([{}, { cursor: 'second' }, { cursor: 'third' }]);
  expect(current.list).not.toHaveBeenCalled();
});

it('a cursor of a version that is gone, or that cannot list any more, has to be dropped', async () => {
  const { version } = paged();
  const started = await cursorOf(on('v1', { v1: version, v2: version }));
  const emptied = mockVersion({ features: { deal: features() }, objects: {} });
  for (const versions of [{ v2: version }, { v1: emptied, v2: version }]) {
    const { crm } = on('v2', versions);
    const refused = await crm.deals.list({ cursor: started });
    expect(refused).toMatchObject({ error: { code: 'validation_failed', issues: [{ path: 'cursor' }] } });
  }
});
