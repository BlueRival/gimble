import type { Issue } from '../model/errors.js';

/** Thrown when the application uses Gimble in a way it never can, such as with connector options that are wrong. */
export class UsageError extends Error {
  override readonly name = 'UsageError';
  /** What is wrong with each value, by its path. Empty when the message says it all. */
  readonly issues: readonly Issue[];

  constructor(message: string, issues: readonly Issue[] = []) {
    super(message);
    this.issues = issues;
  }
}
