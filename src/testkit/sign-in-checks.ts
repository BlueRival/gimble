/** The checks `sign_in` and `limits`: every way to sign in works, and gives the credentials that the limits name. */
import type { AuthMethod, CrmConnector } from '../index.js';
import type { Credentials } from '../connector.js';
import { authMethods } from './fixture-connector.js';
import type { VersionFixtures } from './fixtures.js';

type CredentialKind = Credentials['kind'];

/** What came of one way to sign in: the kind of its credentials, or why it failed. */
export type Tried = { readonly kind: CredentialKind } | { readonly problem: string };

/** The ways to sign in that a connector offers. */
export const offeredMethods = ({ auth }: CrmConnector): readonly AuthMethod[] =>
  authMethods.filter((method) => auth[method] !== undefined);

/** The way to sign in for the calls of a version: the first one that has a fixture. */
export function methodFor(connector: CrmConnector, { signIn }: VersionFixtures): AuthMethod {
  const offered = offeredMethods(connector);
  return offered.find((method) => signIn[method] !== undefined) ?? offered[0] ?? 'oauth';
}

/** A fault of the ways to sign in, before it gets its version. */
interface Problem {
  readonly check: 'sign_in' | 'limits';
  readonly problem: string;
}

/** Tries every way to sign in that the connector offers with its fixture. */
export async function signInProblems(
  connector: CrmConnector,
  fixtures: VersionFixtures,
  attempt: (method: AuthMethod) => Promise<Tried>,
): Promise<readonly Problem[]> {
  const offered = offeredMethods(connector);
  const given = authMethods.filter((method) => fixtures.signIn[method] !== undefined);
  const missing = offered.filter((method) => !given.includes(method));
  const unknown = given.filter((method) => !offered.includes(method));
  const tried = await Promise.all(given.filter((method) => offered.includes(method)).map(attempt));
  const problems = tried.flatMap((one) => ('problem' in one ? [one.problem] : []));
  const signIn = [
    ...missing.map((method) => `the way to sign in "${method}" has no fixture sign-in/${method}.json.`),
    ...unknown.map((method) => `there is a fixture sign-in/${method}.json but no auth.${method}.`),
    ...problems,
  ].map((problem) => ({ check: 'sign_in', problem }) as const);
  // A way to sign in that was not tried could give the kind that a rule is for.
  if (signIn.length > 0) return signIn;
  const kinds = new Set(tried.flatMap((one) => ('kind' in one ? [one.kind] : [])));
  const named = new Set(connector.limits.flatMap(({ credentialKinds = [] }) => credentialKinds));
  return [...named]
    .filter((kind) => !kinds.has(kind))
    .map((kind) => ({ check: 'limits', problem: `a limit rule is for ${kind} credentials, which no sign-in gives.` }));
}
