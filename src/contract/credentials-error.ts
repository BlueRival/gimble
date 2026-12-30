/**
 * Thrown when a connection has no credentials that work: nobody finished its sign-in, or the CRM no longer accepts it.
 * Sign in again with the same id to repair the connection.
 */
export class CredentialsError extends Error {
  override readonly name = 'CredentialsError';
  readonly connectionId: string;
  /** The log has the details under the same id. Absent when no call was made. */
  readonly reference: string | undefined;

  constructor(message: string, connectionId: string, reference?: string) {
    super(message);
    this.connectionId = connectionId;
    this.reference = reference;
  }
}
