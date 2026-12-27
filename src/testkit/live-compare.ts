import { z } from 'zod';
import type { JsonObject, JsonValue } from '../connector.js';
import type { Generated } from './generate.js';
import type { Refs } from './values.js';

// How the live suite compares what it wrote with what the CRM gives back: text exactly, decimals by value, enums by
// option key, dates by date. Only what was written is compared; the record may hold more.

type Scalar = string | number | boolean | null;

interface Pair {
  readonly path: string;
  readonly expected: JsonValue;
  readonly actual: JsonValue | undefined;
}

const decimal = /^(-?)(\d+)(?:\.(\d*))?$/;
/** The kind of an email address or a phone number, by its path. */
const contactKind = /^(?:emails|phones)\[\d+\]\.kind$/;
/** The kind of an address. A CRM with fixed places gives the place that it keeps the address in. */
const addressKind = /^addresses\[\d+\]\.kind$/;
/** A phone number, and the characters between its digits, which a CRM may leave out or change. */
const phoneNumber = /^phones\[\d+\]\.number$/;
const betweenDigits = /[\s().-]/g;
/** The name of an attendee. A CRM may keep the email address only. */
const attendeeName = /^attendees\[\d+\]\.name$/;
const instant = /^\d{4}-\d{2}-\d{2}T/;

export function isList(value: JsonValue | undefined): value is readonly JsonValue[] {
  return Array.isArray(value);
}

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !isList(value);
}

function isScalar(value: JsonValue | undefined): value is Scalar {
  return value !== undefined && typeof value !== 'object';
}

/** A text without the zeros at its end. An expression such as /0+$/ takes the square of the length for this. */
function withoutLastZeros(digits: string): string {
  let end = digits.length;
  while (digits[end - 1] === '0') end -= 1;
  return digits.slice(0, end);
}

function decimalKey([, sign = '', digits = '', decimals = '']: RegExpExecArray): string {
  const whole = digits.replace(/^0+(?=\d)/, '');
  const fraction = withoutLastZeros(decimals);
  const zero = whole === '0' && fraction === '';
  return `${zero ? '' : sign}${whole}${fraction === '' ? '' : `.${fraction}`}`;
}

/** One spelling for each value: "12.50" and 12.5 are the same decimal, two spellings of one time the same time. */
function keyOf(value: Scalar): string {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string') return JSON.stringify(text);
  const number = decimal.exec(text);
  if (number !== null) return decimalKey(number);
  const time = instant.test(text) ? Date.parse(text) : Number.NaN;
  return Number.isNaN(time) ? JSON.stringify(text) : `@${String(time)}`;
}

function childPath(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

function sameScalars(expected: readonly Scalar[], actual: readonly JsonValue[]): boolean {
  const keys = (list: readonly Scalar[]) => list.map(keyOf).sort().join('\n');
  const scalars = actual.filter(isScalar);
  return scalars.length === actual.length && expected.length === actual.length && keys(expected) === keys(scalars);
}

const scheme = /^https?:\/\//;
/** An address without its scheme and the slash at its end, which a CRM may not keep. */
const siteOf = (url: Scalar) => String(url).replace(scheme, '').replace(/\/$/, '');

const digitsOf = (number: Scalar) => String(number).replace(betweenDigits, '');

/** A CRM that keeps no kinds of contact point, or not the written one, gives `other`. */
function sameScalar(path: string, expected: Scalar, actual: JsonValue | undefined): boolean {
  if (actual === 'other' && contactKind.test(path)) return true;
  if (typeof actual === 'string' && addressKind.test(path)) return true;
  if (!isScalar(actual)) return false;
  if (phoneNumber.test(path)) return digitsOf(expected) === digitsOf(actual);
  if (path === 'website') return siteOf(expected) === siteOf(actual);
  return keyOf(expected) === keyOf(actual);
}

/** Compares one pair, and puts the parts of an object or a list on the stack. */
function compare({ path, expected, actual }: Pair, stack: Pair[]): boolean {
  if (isList(expected)) {
    if (!isList(actual)) return false;
    if (expected.every(isScalar)) return sameScalars(expected, actual);
    if (expected.length !== actual.length) return false;
    expected.forEach((item, index) => {
      stack.push({ path: `${path}[${String(index)}]`, expected: item, actual: actual[index] });
    });
    return true;
  }
  if (isObject(expected)) {
    if (!isObject(actual)) return false;
    Object.entries(expected).forEach(([key, item]) => {
      stack.push({ path: childPath(path, key), expected: item, actual: actual[key] });
    });
    return true;
  }
  return sameScalar(path, expected, actual);
}

function sameLink(one: JsonValue, other: JsonValue): boolean {
  if (!isObject(one) || !isObject(other)) return false;
  return one['objectType'] === other['objectType'] && one['id'] === other['id'];
}

/**
 * The record with its links in the order they were written, and without those nobody wrote: a CRM may add the contact
 * and company of a linked deal.
 */
function withoutExtraLinks(expected: JsonObject, actual: JsonValue): JsonValue {
  if (!isObject(actual) || !isList(expected['links']) || !isList(actual['links'])) return actual;
  const held = actual['links'];
  const links = expected['links'].flatMap((written) => held.find((each) => sameLink(written, each)) ?? []);
  return { ...actual, links };
}

const Users = z.looseObject({ ref: z.looseObject({ objectType: z.literal('user') }) });
const isUser = (attendee: JsonValue) => Users.safeParse(attendee).success;

/** The record without the users nobody wrote as attendees: a CRM may add the one who made the meeting. */
function withoutAddedUsers(expected: JsonObject, actual: JsonValue): JsonValue {
  if (!isObject(actual) || !isList(expected['attendees']) || !isList(actual['attendees'])) return actual;
  if (expected['attendees'].some(isUser)) return actual;
  return { ...actual, attendees: actual['attendees'].filter((attendee) => !isUser(attendee)) };
}

/** Where the record differs from what was written, one sentence per field, sorted. */
export function differences(expected: JsonObject, actual: JsonValue): readonly string[] {
  const found: string[] = [];
  const stack: Pair[] = [
    { path: '', expected, actual: withoutAddedUsers(expected, withoutExtraLinks(expected, actual)) },
  ];
  for (let pair = stack.pop(); pair !== undefined; pair = stack.pop()) {
    if (pair.actual === undefined) {
      if (!attendeeName.test(pair.path)) found.push(`${pair.path} is missing.`);
    } else if (!compare(pair, stack)) {
      found.push(`${pair.path} is ${JSON.stringify(pair.actual)}, expected ${JSON.stringify(pair.expected)}.`);
    }
  }
  return found.sort();
}

function customOf(record: JsonObject): JsonObject {
  const custom = record['customFields'];
  return isObject(custom) ? custom : {};
}

function withCustom(record: JsonObject, custom: JsonObject): JsonObject {
  const { customFields: _, ...unified } = record;
  return Object.keys(custom).length === 0 ? unified : { ...unified, customFields: custom };
}

/** A custom reference is compared by id: a record may leave out the object type it points at. */
export function comparable(input: JsonObject): JsonObject {
  const entries = Object.entries(customOf(input)).map(([key, value]): [string, JsonValue] => {
    if (!isObject(value) || value['type'] !== 'reference' || !isObject(value['value'])) return [key, value];
    return [key, { type: 'reference', value: { id: value['value']['id'] ?? null } }];
  });
  return withCustom(input, Object.fromEntries(entries));
}

/**
 * What a won or lost deal gives back: the outcome, for a CRM that keeps the real stage beside it. The CRM may set the
 * day it was closed and its probability itself, so what was written of those is not compared.
 */
export function closedDeal(written: JsonObject, { pipelines }: Refs): JsonObject {
  const stage = pipelines.flatMap(({ stages }) => stages).find(({ id }) => id === written['stageId']);
  if (stage === undefined || stage.outcome === 'open') return written;
  const { stageId: _stage, closeDate: _date, probability: _probability, ...rest } = written;
  return { ...rest, outcome: stage.outcome };
}

/** The cleared fields that stay empty: the CRM fills the close date of a deal it closes. */
export function emptyOf(expected: JsonObject, cleared: readonly string[]): readonly string[] {
  return cleared.filter((name) => name !== 'closeDate' || !('outcome' in expected));
}

const isClear = (value: JsonValue): boolean => isObject(value) && value['type'] === 'clear';

/** What the record holds after the update, and the paths of the fields the update empties. */
export function afterUpdate(created: JsonObject, { changes, clear }: Generated['update']) {
  const changed = Object.entries(customOf(changes));
  const custom = { ...customOf(created), ...Object.fromEntries(changed) };
  const kept = Object.entries(custom).filter(([, value]) => !isClear(value));
  const merged = withCustom({ ...created, ...changes }, Object.fromEntries(kept));
  // The status of a task decides whether it is done, and only the CRM knows how.
  const unknown = 'taskStatus' in changes && !('done' in changes) ? ['done'] : [];
  // A CRM may drop a lost reason when a deal leaves its stage, and give it the probability of the new one.
  const dropped = 'stageId' in changes ? ['lostReason', 'probability'].filter((name) => !(name in changes)) : [];
  const gone = [...clear, ...unknown, ...dropped];
  const expected = Object.fromEntries(Object.entries(merged).filter(([name]) => !gone.includes(name)));
  const emptied = changed.filter(([, value]) => isClear(value)).map(([key]) => `customFields.${key}`);
  return { expected, cleared: [...clear, ...emptied] };
}

function isEmpty(value: JsonValue | undefined): boolean {
  return value === undefined || value === null || value === '' || (isList(value) && value.length === 0);
}

/** A custom field that holds false: in some CRMs a yes or no field is never empty. */
const isUnchecked = (value: JsonValue | undefined): boolean =>
  value !== undefined && isObject(value) && value['type'] === 'boolean' && value['value'] === false;

/** One sentence for each field the update should have emptied and that still holds a value. */
export function stillHeld(value: JsonValue, cleared: readonly string[]): readonly string[] {
  const record = isObject(value) ? value : {};
  return cleared.flatMap((path) => {
    const [first = '', key = ''] = path.split('.');
    const value = first === 'customFields' && path !== first ? customOf(record)[key] : record[path];
    return isEmpty(value) || isUnchecked(value) ? [] : [`${path} should be empty and is ${JSON.stringify(value)}.`];
  });
}
