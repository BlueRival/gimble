import { expect, it } from 'vitest';
import { describe } from '../../../src/runtime/describe.js';

it('puts an error, its cause, and what is no error into words', () => {
  const cause = new Error('ECONNREFUSED');
  expect(describe(new Error('fetch failed', { cause }))).toBe('fetch failed: ECONNREFUSED');
  expect(describe(new Error('Broken'))).toBe('Broken');
  expect(describe('Broken')).toBe('Something that is not an error was thrown.');
});
