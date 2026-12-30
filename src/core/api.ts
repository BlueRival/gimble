import type { CrmConnector, SignInMethods } from '../contract/connector.js';
import type { Logger } from '../contract/services.js';
import type { Storage } from '../contract/storage.js';
import type { Transport, UserId } from '../contract/transport.js';
import type { Issue } from '../model/errors.js';
import type { InputField } from '../model/input.js';
import type { Crm } from '../runtime/api.js';
import type { ConnectionStatus } from './contents.js';

export interface CoreInput {
  /** 32 random bytes as base64, which `openssl rand -base64 32` prints. Credentials are encrypted with it. */
  readonly encryptionKey: string;
  readonly storage: Storage;
  readonly transport: Transport;
  readonly connectors: readonly CrmConnector[];
  readonly logger?: Logger;
}

/** A way to sign in to a CRM. */
export type AuthMethod = keyof SignInMethods;

/** A way to sign in that a connector has and that its options allow. */
export interface AuthOption {
  readonly method: AuthMethod;
  /** Whether a person must go through a sign-in in the browser after `create`. */
  readonly flow: boolean;
  /** What to ask a person for before `create`. */
  readonly fields: readonly InputField[];
}

export interface ConnectorInfo {
  readonly name: string;
  readonly displayName: string;
  readonly auth: readonly AuthOption[];
}

export interface FlowInput {
  /** The user who signs in. The browser must belong to the same user until the sign-in is finished. */
  readonly userId: UserId;
  /** Where the browser goes when it worked, with the query parameter `connectionId`. */
  readonly successUrl: string;
  /**
   * Where the browser goes when it did not, with the query parameters `connectionId` and `error`: `user_mismatch`,
   * `denied`, `expired` or `failed`.
   */
  readonly failureUrl: string;
  /** A connection to sign in again. Its credentials work until the new sign-in is finished. */
  readonly replace?: string;
  /** The answers to the fields of the method, by key. */
  readonly values?: Readonly<Record<string, string>>;
}

export interface FlowAuth {
  /** Starts a sign-in. Keep `id`, and send the browser of the user to `url` within 30 minutes. */
  create: (input: FlowInput) => Promise<{ readonly id: string; readonly url: string }>;
}

/**
 * What came of storing credentials. `rejected`: the answers are wrong or the CRM refuses them. `unavailable`: the CRM
 * could not check them now. An issue that is about no single field has an empty path.
 */
export type Stored =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly error: 'rejected' | 'unavailable'; readonly issues: readonly Issue[] };

export interface DirectAuth {
  /** Checks the credentials with the CRM and stores them as a new connection. */
  create: (values: Readonly<Record<string, string>>) => Promise<Stored>;
  /** Checks the credentials with the CRM and puts them in place of those of a connection. */
  update: (id: string, values: Readonly<Record<string, string>>) => Promise<Stored>;
}

/** Makes, replaces and deletes connections. A method that `connectors()` does not list throws `UsageError`. */
export interface ConnectorAuthApi {
  readonly oauth: FlowAuth;
  readonly clientCredentials: DirectAuth;
  readonly key: DirectAuth;
  readonly certificate: DirectAuth;
  /**
   * `pending`: the sign-in is not finished. `ready`: `connect` works. `failed`: it works again after another sign-in.
   * Throws `UsageError` for an id that this connector does not have.
   */
  status: (id: string) => Promise<ConnectionStatus>;
  /**
   * Ends the sign-in at the CRM when it can, and forgets the connection. An id that is not there is not an error.
   * Throws `UsageError` for an id of another connector.
   */
  delete: (id: string) => Promise<void>;
}

/** One connector of the core. */
export interface ConnectorHandle {
  readonly name: string;
  readonly auth: ConnectorAuthApi;
  /**
   * Opens a connection. Throws `UsageError` for an id that this connector does not have and for a sign-in that is not
   * finished, and `CredentialsError` when a person must sign in again.
   */
  connect: (id: string) => Promise<Crm>;
}

/** The core: it connects the storage, the transport and the connectors with each other. */
export interface Core {
  /** Starts the storage and the transport, and then keeps the credentials of all connections valid. */
  start: () => Promise<void>;
  /** Ends every call, waits for what must be saved, and stops the transport and the storage. */
  stop: () => Promise<void>;
  /** The connectors that were passed in, with the ways to sign in to each. */
  connectors: () => readonly ConnectorInfo[];
  /** Throws `UsageError` for a name that was not passed in. */
  connector: (name: string) => ConnectorHandle;
}
