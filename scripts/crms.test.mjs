import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { crmsPage, currentPage } from './crms.mjs';

it('the page of the connectors says what the installed connectors declare; npm run crms writes it', async () => {
  const page = readFileSync(crmsPage, 'utf8');
  expect(page).toBe(await currentPage(page));
});
