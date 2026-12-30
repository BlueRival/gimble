import { type CrmConnector, ObjectType } from '../index.js';
import { ConnectorProfile, type ConnectorVersion, type ObjectFeature, unifiedFields } from '../connector.js';
import { authMethods } from './fixture-connector.js';

/** One way in which a connector breaks the rules that every connector keeps. */
export interface Fault {
  readonly check: (typeof connectorChecks)[number];
  readonly message: string;
  /** The version and object the fault is in, when it is in one. */
  readonly version?: string;
  readonly objectType?: ObjectType;
}

/** The checks `checkConnector` makes, in the order of `connector-contract.md` section 8. */
export const connectorChecks = [
  'profile',
  'versions',
  'features',
  'fields',
  'deletion',
  'search',
  'sign_in',
  'concurrency',
] as const;

type Handler = Readonly<Partial<Record<'update' | 'delete' | 'search', object>>>;

function profileFaults(connector: CrmConnector): readonly Fault[] {
  const parsed = ConnectorProfile.safeParse(connector);
  return parsed.success
    ? []
    : parsed.error.issues.map(({ path, message }) => ({
        check: 'profile',
        message: `The connector fails the schema ConnectorProfile at "${path.join('.')}": ${message}`,
      }));
}

function versionFaults({ versions, defaultVersion }: CrmConnector): readonly Fault[] {
  if (Object.keys(versions).length === 0) return [{ check: 'versions', message: 'The connector has no versions.' }];
  return Object.hasOwn(versions, defaultVersion)
    ? []
    : [{ check: 'versions', message: `The default version "${defaultVersion}" is not one of the versions.` }];
}

/** A connector without a way to sign in is of no use, and two fields with one key cannot both get an answer. */
function signInFaults({ auth }: CrmConnector): readonly Fault[] {
  const offered = authMethods.filter((method) => auth[method] !== undefined);
  if (offered.length === 0) return [{ check: 'sign_in', message: 'The connector has no way to sign in.' }];
  return offered.flatMap((method) => {
    const keys = (auth[method]?.fields ?? []).map(({ key }) => key);
    const twice = [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))];
    return twice.map((key) => ({
      check: 'sign_in' as const,
      message: `auth.${method} has two fields named "${key}".`,
    }));
  });
}

type Finding = Pick<Fault, 'check'> & { readonly problem: string };

function fieldFaults(objectType: ObjectType, { fields }: ObjectFeature): readonly Finding[] {
  const unified = unifiedFields(objectType);
  const missing = unified.filter((name) => !Object.hasOwn(fields, name));
  const unknown = Object.keys(fields).filter((name) => !unified.includes(name));
  const through = Object.entries(fields).flatMap(([name, { writtenThrough }]) =>
    writtenThrough === undefined || unified.includes(writtenThrough) ? [] : [[name, writtenThrough] as const],
  );
  return [
    ...missing.map((name) => `the features leave out the field "${name}".`),
    ...unknown.map((name) => `the features name "${name}", which is not a unified field.`),
    ...through.map(
      ([name, other]) => `the field "${name}" is written through "${other}", which is not a unified field.`,
    ),
  ].map((problem) => ({ check: 'fields', problem }));
}

/** A handler and the feature that goes with it are both there, or neither. */
function pairFault(check: Fault['check'], [handler, feature]: readonly [boolean, boolean], name: string): Finding[] {
  if (handler === feature) return [];
  const problem = handler ? `it has a ${name} handler but no ${check}.` : `it has ${check} but no ${name} handler.`;
  return [{ check, problem }];
}

function pairFaults(handler: Handler, features: ObjectFeature): readonly Finding[] {
  return [
    ...pairFault('deletion', [handler.delete !== undefined, features.deletion !== undefined], 'delete'),
    ...pairFault('search', [handler.search !== undefined, features.searchFields.length > 0], 'search'),
  ];
}

function concurrencyFaults(handler: Handler, features: ObjectFeature): readonly Finding[] {
  return features.optimisticConcurrency && handler.update === undefined
    ? [{ check: 'concurrency', problem: 'it has optimistic concurrency but no update handler.' }]
    : [];
}

function objectFaults(objectType: ObjectType, handler: Handler | undefined, features: ObjectFeature | undefined) {
  if (handler === undefined && features === undefined) return [];
  if (features === undefined) return [{ check: 'features', problem: 'it has handlers but no features.' } as const];
  if (handler === undefined) return [{ check: 'features', problem: 'it has features but no handlers.' } as const];
  return [
    ...fieldFaults(objectType, features),
    ...pairFaults(handler, features),
    ...concurrencyFaults(handler, features),
  ];
}

function versionObjectFaults(name: string, { objects, features }: ConnectorVersion): readonly Fault[] {
  return ObjectType.options.flatMap((objectType) =>
    objectFaults(objectType, objects[objectType], features[objectType]).map(({ check, problem }) => ({
      check,
      message: `Version "${name}", ${objectType}: ${problem}`,
      version: name,
      objectType,
    })),
  );
}

/**
 * Finds the faults in a connector's code that no connection could work around: a profile that fails its schema,
 * versions that do not fit together, and handlers and features that disagree. An empty list means none were found.
 */
export function checkConnector(connector: CrmConnector): readonly Fault[] {
  return [
    ...profileFaults(connector),
    ...versionFaults(connector),
    ...signInFaults(connector),
    ...Object.entries(connector.versions).flatMap(([name, version]) => versionObjectFaults(name, version)),
  ];
}
