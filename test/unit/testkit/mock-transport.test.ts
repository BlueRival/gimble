import { expect, it } from 'vitest';
import { mockTransport } from '../../../src/testkit/mock-transport.js';

it('takes one function for an event, as every transport does, and says when there is none', async () => {
  const { transport, start } = mockTransport();
  const arrival = { connector: 'acme-crm', id: '1', userId: 'user-1' };
  await expect(start(arrival)).rejects.toThrow('The core has set no function for this event.');
  transport.onSignInStarted(async () => Promise.resolve({ refused: true }));
  expect(await start(arrival)).toEqual({ refused: true });
  expect(() => {
    transport.onSignInStarted(async () => Promise.resolve({ refused: true }));
  }).toThrow('This event has a function already.');
});
