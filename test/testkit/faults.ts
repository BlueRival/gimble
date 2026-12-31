/** What the contract checks report about `httpConnector` when one part of its fixtures changes. */
import type { CrmConnector } from '@gimble/core';
import { type CheckName, runConnectorContract } from '../../src/testkit/contract.js';
import type { Fixtures, VersionFixtures } from '../../src/testkit/fixtures.js';
import { httpVersionFixtures } from './http-connector.js';

/** The fixtures of `httpConnector` with some parts replaced. */
export const versionOf = (changes: Partial<VersionFixtures>): Fixtures => ({
  v1: { ...httpVersionFixtures, ...changes },
});

/** The failing entries of the checks named, as check and message. */
export async function faultsIn(checks: readonly CheckName[], fixtures: Fixtures, connector: CrmConnector) {
  const report = await runConnectorContract({ connector, fixtures });
  return report.flatMap((entry) =>
    checks.includes(entry.check) && !entry.passed ? [[entry.check, entry.message]] : [],
  );
}
