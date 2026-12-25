// Runs the example of the overview page as it stands, against a mock of the CRM's network.
// A comment line under a console.log is what that line prints.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import { afterEach, expect, it, vi } from 'vitest';

const repository = path.resolve(import.meta.dirname, '..');
const example = readFileSync(path.join(repository, 'site/pages/overview/examples/contacts.md'), 'utf8');

const time = '2026-01-02T03:04:05.000Z';
const contact = (id, firstname, lastname) => ({
  id,
  properties: { firstname, lastname, createdate: time, lastmodifieddate: time, hs_object_id: id },
  createdAt: time,
  updatedAt: time,
  archived: false,
});

// The answers, by the address without its version. Every other address answers with an empty list.
const answers = {
  '/account-info/details': { portalId: 1001, companyCurrency: 'USD', additionalCurrencies: [], timeZone: 'US/Eastern' },
  '/crm/objects/contacts': { results: [contact('601', 'Ada', 'Example'), contact('602', 'Ben', 'Sample')] },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('prints what the page says it prints', async () => {
  const code = /```javascript[^\n]*\n([\s\S]*?)```/.exec(example)[1];
  const promised = [...code.matchAll(/^console\.log\(.*\);\n\/\/ (.*)$/gm)].map((match) => match[1]);
  const asked = [];
  vi.stubEnv('HUBSPOT_TOKEN', 'token-1');
  vi.stubGlobal('fetch', async (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    asked.push(pathname);
    return Response.json(answers[pathname.replace(/\/\d{4}-\d{2}\//, '/')] ?? { status: 'COMPLETE', results: [] });
  });
  const printed = [];
  vi.spyOn(console, 'log').mockImplementation((value) => printed.push(inspect(value)));

  const file = path.join(repository, '.cache/site-examples/contacts.mjs');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, code);
  await import(pathToFileURL(file).href);

  expect(promised).toHaveLength(1);
  expect(printed, asked.join(' ')).toEqual(promised);
});
