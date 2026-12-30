import { expect, test } from 'vitest';
import { fail } from '../../../src/contract/outcome.js';
import { createEnvironment } from '../../../src/runtime/environment.js';
import { finishFailure } from '../../../src/runtime/report.js';
import { fakeClock } from '@gimble/core/testkit';
import { mockLogger } from '../../support/mock-logger.js';

const origin = { connector: 'example-crm', version: 'v2' };

function setUp() {
  const log = mockLogger();
  return { env: createEnvironment({ clock: fakeClock(), logger: log.logger }), log };
}

test('the words of the CRM go to the log with a reference, and the application gets only the reference', () => {
  const { env, log } = setUp();
  const diagnostic = { code: 'E7', message: 'Jane Doe changed it' };
  const failure = { ...fail('conflict', 'It was changed.'), diagnostic };
  const { error } = finishFailure({ env, origin, operation: 'deal.update' }, failure);
  const { reference } = error;
  expect(log.logged).toEqual([
    {
      level: 'warn',
      event: 'call_failed',
      fields: {
        ...origin,
        reference,
        operation: 'deal.update',
        errorCode: 'conflict',
        vendorCode: 'E7',
        vendorMessage: 'Jane Doe changed it',
      },
    },
  ]);
  expect(error).toEqual({ ...fail('conflict', 'It was changed.').error, operation: 'deal.update', reference });
});

test('what a connector adds to an error does not reach the application', () => {
  const { error: plain } = fail('conflict', 'It was changed.');
  const error = { ...plain, vendorCode: 'E7' };
  const finished = finishFailure({ env: setUp().env, origin, operation: 'deal.update' }, { ok: false, error });
  expect(finished.error).toEqual({ ...plain, operation: 'deal.update', reference: finished.error.reference });
});

test('a bug is logged as an error, and an everyday answer for debugging only', () => {
  const { env, log } = setUp();
  finishFailure({ env, origin, operation: 'deal.get' }, fail('internal', 'A bug.'));
  finishFailure({ env, origin, operation: 'deal.get' }, fail('not_found', 'It is not there.'));
  expect(log.logged.map(({ level }) => level)).toEqual(['error', 'debug']);
});
