import { z } from 'zod';
import { ConnectionData } from '../model/connection.js';
import { Instant } from '../model/primitives.js';

/** The user of the application who signs in. The transport tells it, and Gimble only compares it. */
export const UserIdSchema = z.union([z.string().min(1), z.number().refine((id) => id !== 0, 'A user id cannot be 0.')]);

/** A sign-in in the browser that is not finished. */
export const SignInData = z
  .strictObject({
    userId: UserIdSchema,
    successUrl: z.string(),
    failureUrl: z.string(),
    values: z.record(z.string(), z.string()).readonly(),
    /** What the CRM must send back. It starts with the id of the connection. */
    state: z.string(),
    /** The sign-in page of the CRM. */
    url: z.string(),
    pkceVerifier: z.string().exactOptional(),
    expiresAt: Instant,
    /** Set when the browser came back, so that a code is used once. */
    taken: z.literal(true).exactOptional(),
  })
  .readonly();
export type SignInData = z.infer<typeof SignInData>;

/** What is inside the encrypted part of a stored record. */
export const Contents = z
  .strictObject({
    /** Absent until a sign-in worked. */
    connection: ConnectionData.exactOptional(),
    /** Set when the CRM no longer accepts the credentials. */
    ended: z.literal(true).exactOptional(),
    /** A sign-in under way. The credentials of `connection` work until it is finished. */
    signIn: SignInData.exactOptional(),
  })
  .readonly();
export type Contents = z.infer<typeof Contents>;

/** Whether a connection can be used: not yet, now, or only after another sign-in. */
export type ConnectionStatus = 'pending' | 'ready' | 'failed';

export const isExpired = ({ expiresAt }: SignInData, nowMs: number): boolean => Date.parse(expiresAt) <= nowMs;

export function statusOf({ connection, ended, signIn }: Contents, nowMs: number): ConnectionStatus {
  if (connection !== undefined && ended === undefined) return 'ready';
  return signIn === undefined || isExpired(signIn, nowMs) ? 'failed' : 'pending';
}

/** The contents without the sign-in, which was finished or cancelled. */
export function withoutSignIn({ signIn: _, ...rest }: Contents): Contents {
  return rest;
}
