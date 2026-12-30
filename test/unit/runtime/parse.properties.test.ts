// Property tests (checklist E11) for every function that reads a value from outside: vendor bytes and
// cursors. The seed is fixed, so a run is the same every time.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decodeCursor, encodeCursor, openCursor, wrapCursor } from '../../../src/runtime/cursor.js';
import { decodeOpaque, encodeOpaque, parseInput, parseJson } from '../../../src/runtime/parse.js';

const runs = { seed: 20261220, numRuns: 200 };
const text = fc.string({ unit: 'binary', maxLength: 60 });
const json = fc.jsonValue({ maxDepth: 3 });
const object = fc.dictionary(fc.string({ maxLength: 8 }), json, { maxKeys: 5 });
/** Compares as JSON text, the form these values travel in, so -0 and 0 count as the same. */
const same = (parsed: { readonly ok: boolean; readonly value?: z.core.util.JSONType }, value: fc.JsonValue) => {
  expect(parsed.ok).toBe(true);
  expect(JSON.stringify(parsed.value)).toBe(JSON.stringify(value));
};

describe('parseJson and parseInput', () => {
  it('give back any JSON value unchanged, and refuse with an issue what is not JSON, never throwing', async () => {
    await fc.assert(
      fc.property(json, (value) => {
        same(parseJson(JSON.stringify(value), z.json()), value);
        same(parseInput(value, z.json()), value);
      }),
      runs,
    );
    await fc.assert(
      fc.property(text, (bytes) => {
        const parsed = parseJson(bytes, z.json());
        expect(parsed.ok).toBe(isJson(bytes));
        if (!parsed.ok) expect(parsed.issues.length).toBeGreaterThan(0);
      }),
      runs,
    );
  });

  it('refuse what JSON cannot hold, never throwing', () => {
    const loop: { self?: object } = {};
    loop.self = loop;
    for (const value of [loop, 1n, undefined, () => 1]) {
      expect(parseInput(value, z.any())).toMatchObject({ ok: false });
    }
  });

  it('report every issue with the path of the value that is wrong', async () => {
    const schema = z.array(z.strictObject({ n: z.number().int() }));
    await fc.assert(
      fc.property(fc.array(fc.oneof(fc.integer(), fc.string({ maxLength: 3 })), { maxLength: 6 }), (values) => {
        const parsed = parseJson(JSON.stringify(values.map((n) => ({ n }))), schema);
        const wrong = values.flatMap((value, index) => (typeof value === 'string' ? [`${String(index)}.n`] : []));
        expect(parsed.ok ? [] : parsed.issues.map(({ path }) => path)).toEqual(wrong);
      }),
      runs,
    );
  });
});

function isJson(bytes: string): boolean {
  try {
    JSON.parse(bytes);
    return true;
  } catch {
    return false;
  }
}

describe('opaque values', () => {
  it('give back any JSON object they packed, and refuse any other text without throwing', async () => {
    await fc.assert(
      fc.property(object, (value) => {
        same(decodeOpaque(encodeOpaque(value), z.json()), value);
      }),
      runs,
    );
    await fc.assert(
      fc.property(text, (bytes) => {
        expect(decodeOpaque(bytes, z.strictObject({ v: z.literal(1) })).ok).toBe(false);
      }),
      runs,
    );
  });
});

describe('cursors', () => {
  const owner = fc.record({ connector: fc.string({ maxLength: 10 }), operation: fc.string({ maxLength: 10 }) });
  const next = fc.string({ minLength: 1, maxLength: 40 });

  it('give back the version and position to the call that made them, and to no other', async () => {
    await fc.assert(
      fc.property(owner, fc.string({ maxLength: 6 }), next, (mine, version, position) => {
        const cursor = wrapCursor(mine, version, position);
        expect(openCursor(mine, cursor)).toEqual({ ok: true, value: { version, next: position } });
        expect(openCursor({ ...mine, connector: `${mine.connector}x` }, cursor).ok).toBe(false);
        expect(openCursor({ ...mine, operation: `${mine.operation}x` }, cursor).ok).toBe(false);
      }),
      runs,
    );
  });

  it('refuse any text that is not a cursor with validation_failed, never throwing', async () => {
    await fc.assert(
      fc.property(text, (bytes) => {
        const opened = openCursor({ connector: 'c', operation: 'list' }, bytes);
        expect(opened).toMatchObject({ ok: false, error: { code: 'validation_failed' } });
        expect(decodeCursor(bytes, z.strictObject({ page: z.int() }))).toMatchObject({ ok: false });
      }),
      runs,
    );
  });

  it('give back every field a connector packed into one position', async () => {
    const fields = fc.record({ page: fc.integer(), after: fc.string({ maxLength: 20 }) });
    const schema = z.strictObject({ page: z.int(), after: z.string() });
    await fc.assert(
      fc.property(fields, (value) => {
        const opened = decodeCursor(encodeCursor(value), schema);
        expect(opened).toMatchObject({ ok: true });
        expect(JSON.stringify(opened.ok ? opened.value : null)).toBe(JSON.stringify(value));
      }),
      runs,
    );
  });
});
