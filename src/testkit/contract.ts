import { type CrmConnector, ObjectType } from '../index.js';
import type { ConnectorVersion } from '../connector.js';
import { agreementFaults } from './agreement.js';
import { checkConnector, connectorChecks, type Fault } from './connector-check.js';
import { handlerOf } from './fixture-connector.js';
import { fixtureChecks, fixtureFaults } from './fixture-checks.js';
import type { Fixtures, VersionFixtures } from './fixtures.js';

/** The name of every check of the contract suite, in the order of the report. */
export const contractChecks = [...connectorChecks, 'fixtures', ...fixtureChecks] as const;

/** The name of one check of the contract suite. */
export type CheckName = (typeof contractChecks)[number];

/** The result of one check, on the version and object it ran on when it ran on one. */
export type CheckResult = {
  readonly check: CheckName;
  readonly version?: string;
  readonly objectType?: ObjectType;
} & ({ readonly passed: true } | { readonly passed: false; readonly message: string });

/** Every check the contract suite made. The connector passes when no entry has `passed: false`. */
export type ContractReport = readonly CheckResult[];

export interface ContractInput {
  /** The connector, made with options that turn on every way to sign in it has. */
  readonly connector: CrmConnector;
  /** The connector's fixtures, as `loadFixtures` reads them. */
  readonly fixtures: Fixtures;
}

type Failure = Omit<Fault, 'check'>;

interface ObjectFixtures {
  readonly version: string;
  readonly objectType: ObjectType;
  readonly given: VersionFixtures;
}

function objectFailures({ version, objectType, given }: ObjectFixtures, handlers: object | undefined) {
  const calls = Object.entries(given.calls[objectType] ?? {});
  if (calls.length === 0 && given.fields[objectType] === undefined) return [];
  const problems =
    handlers === undefined
      ? ['there are fixtures but no handlers.']
      : calls
          .filter(([, { operation }]) => !Object.hasOwn(handlers, handlerOf[operation]))
          .map(([name, { operation }]) => `the case "${name}" calls ${operation}, which has no handler.`);
  const prefix = `Version "${version}", ${objectType}: `;
  return problems.map((problem) => ({ version, objectType, message: `${prefix}${problem}` }));
}

/** Fixtures that no handler of the connector could be run against. */
function fixtureFailures(versions: Readonly<Record<string, ConnectorVersion>>, fixtures: Fixtures): readonly Failure[] {
  return Object.entries(fixtures).flatMap(([version, given]): readonly Failure[] => {
    const { objects } = versions[version] ?? {};
    if (objects === undefined) {
      return [{ version, message: `The fixtures have version "${version}", which the connector does not.` }];
    }
    return ObjectType.options.flatMap((objectType) =>
      objectFailures({ version, objectType, given }, objects[objectType]),
    );
  });
}

function results(check: CheckName, failures: readonly Failure[]): readonly CheckResult[] {
  if (failures.length === 0) return [{ check, passed: true }];
  return failures.map((failure) => ({ check, ...failure, passed: false }));
}

/** The fixture checks on the fixtures of every version the connector has. */
async function runFaults({ connector, fixtures }: ContractInput) {
  const runs = Object.entries(fixtures).filter(([version]) => Object.hasOwn(connector.versions, version));
  const found = await Promise.all(
    runs.map(async ([version, given]) => ({
      version,
      ...(await fixtureFaults({ connector, version, fixtures: given })),
    })),
  );
  const agreement = agreementFaults(found).map((fault) => ({ check: 'agreement' as const, ...fault }));
  return [...found.flatMap(({ faults }) => faults), ...agreement];
}

/**
 * Runs the contract suite of `connector-contract.md` section 9 on a connector and its fixtures, and reports every
 * check. It calls no test framework: the connector's test asserts that the report has no failures.
 */
export async function runConnectorContract(input: ContractInput): Promise<ContractReport> {
  const { connector, fixtures } = input;
  const unused = fixtureFailures(connector.versions, fixtures).map((fault) => ({
    check: 'fixtures' as const,
    ...fault,
  }));
  const faults = [...checkConnector(connector), ...unused, ...(await runFaults(input))];
  return contractChecks.flatMap((check) =>
    results(
      check,
      faults.filter((fault) => fault.check === check),
    ),
  );
}
