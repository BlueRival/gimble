// The custom fields that a CRM keeps as HTML. The application reads and writes them as plain text, as it does a body.
import type { ConnectorField } from '../contract/connector.js';
import type { CustomFields, CustomFieldWrite, FieldDefinition } from '../model/fields.js';
import { htmlToText, textToHtml } from './html.js';

type Definitions = readonly ConnectorField[];

/** The definition the application gets: without what only Gimble needs to know. */
export function publicField({ html: _html, ...definition }: ConnectorField): FieldDefinition {
  return definition;
}

const richKeys = (definitions: Definitions): ReadonlySet<string> =>
  new Set(definitions.filter(({ html }) => html === true).map(({ key }) => key));

/** The custom fields of a record with plain text in place of HTML. HTML that shows no text is no value. */
export function richToText(fields: CustomFields, definitions: Definitions): CustomFields {
  const rich = richKeys(definitions);
  const entries = Object.entries(fields).flatMap(([key, field]) => {
    if (field.type !== 'textarea' || !rich.has(key)) return [[key, field] as const];
    const value = htmlToText(field.value);
    return value === '' ? [] : [[key, { ...field, value }] as const];
  });
  return Object.fromEntries(entries);
}

/** The changes to send, with HTML in place of plain text where the CRM keeps HTML. */
export function textToRich(changes: CustomFieldWrite, definitions: Definitions): CustomFieldWrite {
  const rich = richKeys(definitions);
  const entries = Object.entries(changes).map(([key, change]) =>
    change.type === 'textarea' && rich.has(key)
      ? ([key, { ...change, value: textToHtml(change.value) }] as const)
      : ([key, change] as const),
  );
  return Object.fromEntries(entries);
}
