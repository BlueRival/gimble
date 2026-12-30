import * as core from '@gimble/core';
import * as pointer from 'gimble';

if (typeof core.createCore !== 'function') throw new Error('The core has no createCore function.');
if (pointer.createCore !== core.createCore) throw new Error('gimble gives another createCore than @gimble/core.');
console.log('Loaded with import.');
