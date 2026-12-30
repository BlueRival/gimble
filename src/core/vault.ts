import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type { Credential } from '../contract/storage.js';
import { UsageError } from '../contract/usage-error.js';
import { parseJson } from '../runtime/parse.js';

type Place = Pick<Credential, 'id' | 'type'>;

/** Encrypts what is stored. A value opens only in the record it was made for. */
export interface Vault {
  seal: (place: Place, data: object) => string;
  /** Throws when the value was made with another key, or for another record. */
  open: <T>(credential: Credential, schema: z.ZodType<T>) => T;
}

const [algorithm, ivBytes, tagBytes, keyBytes] = ['aes-256-gcm', 12, 16, 32] as const;

const boundTo = ({ type, id }: Place) => Buffer.from(JSON.stringify([type, id]));

function decrypted(key: Uint8Array, sealed: Buffer, place: Place): string | undefined {
  const [iv, tag] = [sealed.subarray(0, ivBytes), sealed.subarray(ivBytes, ivBytes + tagBytes)];
  if (tag.length < tagBytes) return undefined;
  const decipher = createDecipheriv(algorithm, key, iv, { authTagLength: tagBytes });
  decipher.setAAD(boundTo(place)).setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(sealed.subarray(ivBytes + tagBytes)), decipher.final()]).toString();
  } catch {
    return undefined;
  }
}

/** `encryptionKey` is 32 random bytes as base64, which `openssl rand -base64 32` prints. */
export function createVault(encryptionKey: string): Vault {
  const key = Buffer.from(encryptionKey, 'base64');
  if (key.length !== keyBytes) {
    throw new UsageError('encryptionKey must be 32 random bytes as base64. "openssl rand -base64 32" prints one.');
  }
  return {
    seal: (place, data) => {
      const iv = randomBytes(ivBytes);
      const cipher = createCipheriv(algorithm, key, iv, { authTagLength: tagBytes }).setAAD(boundTo(place));
      const body = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
    },
    open: (credential, schema) => {
      const text = decrypted(key, Buffer.from(credential.secret, 'base64'), credential);
      const parsed = text === undefined ? undefined : parseJson(text, schema);
      if (parsed?.ok === true) return parsed.value;
      throw new Error(`The stored credentials of ${credential.id} cannot be opened. Check encryptionKey.`);
    },
  };
}
