const core = require('@gimble/core');
const pointer = require('gimble');

if (typeof core.connect !== 'function') throw new Error('The core has no connect function.');
if (pointer.connect !== core.connect) throw new Error('gimble gives another connect than @gimble/core.');
console.log('Loaded with require.');
