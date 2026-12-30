// Loads gimble from a plain JavaScript CommonJS module, the way an application that uses `require` does.

const assert = require('node:assert/strict');
const { Decimal, createCore } = require('@gimble/core');
const { decodeCursor, encodeCursor } = require('@gimble/core/connector');

assert.equal(typeof createCore, 'function');
assert.equal(Decimal.parse('12.50'), '12.50');
assert.equal(Decimal.safeParse('1e3').success, false);
assert.equal(typeof decodeCursor(encodeCursor({ page: 2 }), Decimal).ok, 'boolean');
console.log('cjs: ok');
