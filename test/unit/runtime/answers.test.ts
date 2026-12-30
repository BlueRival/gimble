import { expect, it } from 'vitest';
import type { InputField } from '../../../src/model/input.js';
import { checkAnswers } from '../../../src/runtime/answers.js';

const options = [
  { value: 'eu', label: 'Europe' },
  { value: 'us', label: 'United States' },
];
const fields: readonly InputField[] = [
  { key: 'region', label: 'Region', type: 'choice', required: true, options },
  { key: 'note', label: 'Note', type: 'text', required: false },
];

it('an answer must be one of the options, and only what the form asks for goes on', () => {
  expect(checkAnswers(fields, { region: 'eu', note: '', other: 'x' })).toEqual({ ok: true, value: { region: 'eu' } });
  expect(checkAnswers(fields, { region: 'mars' })).toMatchObject({ error: { issues: [{ path: 'region' }] } });
  expect(
    checkAnswers(
      fields.slice(0, 1).map((field) => ({ ...field, options: [] })),
      { region: 'eu' },
    ),
  ).toMatchObject({
    ok: false,
  });
});
