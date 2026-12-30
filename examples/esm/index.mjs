// Loads gimble from a plain JavaScript ES module, the way an application that uses `import` does.

import assert from 'node:assert/strict';
import { Decimal, createCore } from '@gimble/core';
import { decodeCursor, encodeCursor } from '@gimble/core/connector';

assert.equal(typeof createCore, 'function');
assert.equal(Decimal.parse('12.50'), '12.50');
assert.equal(Decimal.safeParse('1e3').success, false);
assert.equal(typeof decodeCursor(encodeCursor({ page: 2 }), Decimal).ok, 'boolean');
console.log('esm: ok');
