import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import type { UpdateConnection } from '../index.js';
import { heldConnection } from './open-crm.js';

/** The connection that an earlier run kept in the file, or undefined when there is none. */
export async function earlierConnection(file: string | undefined): Promise<string | undefined> {
  return file !== undefined && existsSync(file) ? readFile(file, 'utf8') : undefined;
}

/**
 * Keeps a connection for the next run, and gives the `update` that keeps each token the CRM renews. Only the owner of
 * the file can read it, because it holds the credentials of the account. Without a file, nothing is kept after the run.
 */
export async function keepConnection(file: string | undefined, connection: string): Promise<UpdateConnection> {
  const held = heldConnection(connection);
  if (file === undefined) return held;
  await writeFile(file, connection, { mode: 0o600 });
  return async (work) =>
    held(async (saved) => {
      const next = await work(saved);
      await writeFile(file, next);
      return next;
    });
}
