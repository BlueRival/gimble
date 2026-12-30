import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createVault } from '../../../src/core/vault.js';

const key = Buffer.alloc(32, 1).toString('base64');
const Secret = z.strictObject({ token: z.string() });
const place = { id: 'id-1', type: 'example-crm' };
const stored = (secret: string, changes: object = {}) => ({
  ...place,
  secret,
  options: {},
  dueAt: null,
  version: 1,
  ...changes,
});

describe('a vault', () => {
  it('gives back what it sealed, and seals the same value differently each time', () => {
    const vault = createVault(key);
    const [one, other] = [vault.seal(place, { token: 'Caf\u00e9' }), vault.seal(place, { token: 'Caf\u00e9' })];
    expect(vault.open(stored(one), Secret)).toEqual({ token: 'Caf\u00e9' });
    expect(vault.open(stored(other), Secret)).toEqual({ token: 'Caf\u00e9' });
    expect(one).not.toBe(other);
    expect(Buffer.from(one, 'base64').toString('latin1')).not.toContain('Caf');
  });

  it('refuses a value of another record, so that credentials cannot be moved in the database', () => {
    const vault = createVault(key);
    const sealed = vault.seal(place, { token: 't' });
    for (const moved of [{ id: 'id-2' }, { type: 'other-crm' }]) {
      expect(() => vault.open(stored(sealed, moved), Secret)).toThrow('cannot be opened');
    }
  });

  it('refuses a value that was changed, cut short, or made with another key, and shows nothing of it', () => {
    const vault = createVault(key);
    const sealed = Buffer.from(vault.seal(place, { token: 'secret-1' }), 'base64');
    const changed = Buffer.from(sealed);
    changed.writeUInt8(changed.readUInt8(30) === 0 ? 1 : 0, 30);
    const foreign = createVault(randomBytes(32).toString('base64')).seal(place, { token: 'secret-1' });
    const values = [changed.toString('base64'), sealed.subarray(0, 20).toString('base64'), '', 'not base64', foreign];
    for (const value of values) {
      expect(() => vault.open(stored(value), Secret)).toThrow(
        'The stored credentials of id-1 cannot be opened. Check encryptionKey.',
      );
    }
  });

  it('refuses a key that is not 32 bytes', () => {
    for (const wrong of ['', 'short', Buffer.alloc(31).toString('base64'), Buffer.alloc(33).toString('base64')]) {
      expect(() => createVault(wrong)).toThrow('encryptionKey must be 32 random bytes as base64');
    }
  });
});
