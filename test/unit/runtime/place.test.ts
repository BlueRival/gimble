import { expect, it } from 'vitest';
import { fail } from '../../../src/contract/outcome.js';
import { placeToSend } from '../../../src/runtime/place.js';

it('names no place when the pipelines cannot be read', async () => {
  const unavailable = fail('unavailable', 'Try again later.');
  const facts = { read: async () => ({ ok: true as const, value: {} }), pipelines: async () => unavailable };
  expect(await placeToSend('p-2', facts)).toBe(unavailable);
});
