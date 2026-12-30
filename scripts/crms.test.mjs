import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as hubspot from '../test/real/packages/gimble-hubspot.mjs';
import { connectorIn, crmsPage, currentPage } from './crms.mjs';

it('the page of the connectors says what the installed connectors declare; npm run crms writes it', async () => {
  const page = readFileSync(crmsPage, 'utf8');
  expect(page).toBe(await currentPage(page));
});

it('finds a connector that is a class among the exports of its package', () => {
  const other = { checkOptions: () => undefined };
  expect(connectorIn('@gimble/hubspot', { ...other, ...hubspot })).toMatchObject({ displayName: 'HubSpot' });
  expect(() => connectorIn('@gimble/other', other)).toThrow('@gimble/other has no connector');
});
