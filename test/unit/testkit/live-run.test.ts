import { CrmError } from '@gimble/server';
import { describe, expect, test } from 'vitest';
import { checked } from '../../../src/testkit/live-run.js';

describe('checked', () => {
  test('a refused write is reported with each field that was refused', () => {
    const [code, message] = ['validation_failed', 'Some input is not valid.'];
    const error = CrmError.parse({ code, message, retryable: false, reference: 'r1' });
    const issues = [{ path: 'addresses', message: 'Give one address.' }];
    const reported = 'validation_failed: Some input is not valid.';
    expect(checked({ ok: false, error })).toEqual({ ok: false, message: reported });
    expect(checked({ ok: false, error: { ...error, issues } })).toEqual({
      ok: false,
      message: `${reported} addresses: Give one address.`,
    });
  });
});
