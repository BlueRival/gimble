import type { z } from 'zod';
import type { ConnectorField } from '../contract/connector.js';
import type { Outcome } from '../contract/outcome.js';
import { checkFieldsOnRead } from '../fields/check.js';
import { richToText } from '../fields/rich.js';
import type { Issue } from '../model/errors.js';
import type { CustomFields } from '../model/fields.js';
import { type ObjectType, type Page, page } from '../model/operations.js';
import type { RemoteId } from '../model/primitives.js';
import { recheck } from './facts.js';
import { badOutput, received } from './output.js';
import type { Site } from './report.js';
import type { Session } from './session.js';

/** The parts of a record that are looked at here, whatever the object is. */
export interface Row {
  readonly id: RemoteId;
  readonly customFields?: CustomFields;
  /** Only a deal is in a pipeline. */
  readonly pipelineId?: RemoteId;
}

/** A call that the connector has answered. */
export interface Answered {
  readonly session: Session;
  readonly site: Site;
  readonly objectType: ObjectType;
  /** The CRM has already changed a record, so a failure must not look as if trying again were safe. */
  readonly wrote: boolean;
  /** The custom fields the application asked for. Absent means all. */
  readonly keys?: readonly string[] | undefined;
}

const unchecked: readonly Issue[] = [
  { path: 'customFields', message: 'The record was written, but its fields could not be checked.' },
];

/** The record with its custom fields as the application reads them: only those it asked for, and none as HTML. */
function shown<R extends Row>(record: R, definitions: readonly ConnectorField[], keys: Answered['keys']): R {
  const wanted = Object.entries({ ...record.customFields }).filter(([key]) => keys === undefined || keys.includes(key));
  return { ...record, customFields: richToText(Object.fromEntries(wanted), definitions) };
}

/**
 * Checks custom fields against their definitions, and gives what makes a record the one the application reads. `prefix`
 * gives the start of the path of each record.
 */
async function readCustomFields<R extends Row>(
  { session, site, objectType, wrote, keys }: Answered,
  records: readonly R[],
  prefix: (index: number) => string,
): Promise<Outcome<(record: R) => R>> {
  if (records.every(({ customFields = {} }) => Object.keys(customFields).length === 0)) {
    return { ok: true, value: (record) => record };
  }
  /** The definitions the records were checked against last. */
  let fitting: readonly ConnectorField[] = [];
  const problems = (definitions: readonly ConnectorField[]): readonly Issue[] | undefined => {
    fitting = definitions;
    const issues = records.flatMap(({ customFields = {} }, index) =>
      checkFieldsOnRead(customFields, definitions).map((issue) => ({ ...issue, path: prefix(index) + issue.path })),
    );
    return issues.length === 0 ? undefined : issues;
  };
  const checked = await recheck(session.facts.definitions, objectType, problems);
  if (!checked.ok) return wrote ? badOutput(site, unchecked) : checked;
  if (checked.value !== undefined) return badOutput(site, checked.value);
  return { ok: true, value: (record) => shown(record, fitting, keys) };
}

export async function receiveRecord<R extends Row>(
  answered: Answered,
  schema: z.ZodType<R, object>,
  outcome: Outcome<R>,
): Promise<Outcome<R>> {
  const record = await received(answered.site, schema, outcome);
  if (!record.ok) return record;
  const read = await readCustomFields(answered, [record.value], () => '');
  return read.ok ? { ok: true, value: read.value(record.value) } : read;
}

/** Checks a page of records. */
export async function receiveRecords<R extends Row>(
  answered: Answered,
  schema: z.ZodType<R, object>,
  outcome: Outcome<Page<R>>,
): Promise<Outcome<Page<R>>> {
  const listed = await received<Page<R>, Page<object>>(answered.site, page(schema), outcome);
  if (!listed.ok) return listed;
  const read = await readCustomFields(answered, listed.value.items, (index) => `items.${index}.`);
  return read.ok ? { ok: true, value: { ...listed.value, items: listed.value.items.map(read.value) } } : read;
}

/** Turns the position of the connector in a page into the cursor the application gets. */
export function rewrap<T>(outcome: Outcome<Page<T>>, wrap: (next: string) => string): Outcome<Page<T>> {
  if (!outcome.ok) return outcome;
  const { items, nextCursor } = outcome.value;
  return { ok: true, value: nextCursor === undefined ? { items } : { items, nextCursor: wrap(nextCursor) } };
}
