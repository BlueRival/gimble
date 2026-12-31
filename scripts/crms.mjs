// What the connectors on npm declare, for the table on the page that site/project.yaml gives them. The connectors are
// the development dependencies whose package the page lists, so a new one needs a line in both files and none here.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { crmTable, withParts } from './crm-table.mjs';

const repository = path.resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(repository, file), 'utf8');

/** The page the connectors share. */
export const crmsPage = path.join(repository, 'site/pages/crms/page.md');

// A connector says what it supports without a request, so it gets values of no use anywhere.
const samples = [{ clientId: 'sample', clientSecret: 'sample' }, { clientId: 'sample' }, {}];

/** What `make` gives for the first sample that it takes, or undefined. */
const madeWith = (make) => {
  for (const options of samples) {
    try {
      return make(options);
    } catch {
      // The next sample may be what this connector takes.
    }
  }
  return undefined;
};

// A connector is a class. One from before createCore is an object with a manifest and a function `configure`.
// The second kind goes when every connector on npm is a class.
const connectorOf = (value) => {
  if (value?.manifest !== undefined) {
    const { displayName } = value.manifest;
    return madeWith((options) => ({ displayName, ...value.configure(options) }));
  }
  const made = typeof value === 'function' ? madeWith((options) => new value(options)) : undefined;
  return made?.versions === undefined ? undefined : made;
};

// The operations are the methods a connector has, and only one of them has a name of two words.
const operationsOf = (handler) => Object.keys(handler).map((name) => (name === 'listDeleted' ? 'list_deleted' : name));

// Stopgap: a connector from before 0.1.0 says company where the model says organization. This goes when the development
// dependencies are the connectors of 0.1.0.
const renamed = (objects) =>
  JSON.parse(JSON.stringify(objects).replaceAll('company', 'organization').replaceAll('Company', 'Organization'));

const declared = ({ connector, anchor }) => {
  const { displayName, versions, defaultVersion } = connector;
  const { features, objects } = versions[defaultVersion];
  const both = Object.entries(objects).map(([type, handler]) => [
    type,
    { ...features[type], operations: operationsOf(handler) },
  ]);
  return { anchor, name: displayName, objects: renamed(Object.fromEntries(both)) };
};

/** The connector that the package `name` exports, made with sample options. */
export const connectorIn = (name, exports) => {
  const [connector] = Object.values(exports).flatMap((value) => connectorOf(value) ?? []);
  if (connector === undefined) throw new Error(`${name} has no connector that takes a sample in scripts/crms.mjs.`);
  return connector;
};

/** The table and the notes for the connectors as they are installed, in the order of their sections on the page. */
export const currentParts = async (page) => {
  const { devDependencies } = JSON.parse(read('package.json'));
  const listed = parse(read('site/project.yaml')).packages.filter((each) => each.package in devDependencies);
  const placed = listed.map((each) => ({ ...each, place: page.indexOf(`{#${each.anchor}}`) }));
  for (const { anchor, place } of placed)
    if (place === -1) throw new Error(`${crmsPage} has no heading with {#${anchor}}.`);
  const found = await Promise.all(
    placed
      .toSorted((one, other) => one.place - other.place)
      .map(async (each) => ({ anchor: each.anchor, connector: connectorIn(each.package, await import(each.package)) })),
  );
  return crmTable(found.map(declared));
};

/** The page as it should be, from the page as it is. */
export const currentPage = async (page) => withParts(page, await currentParts(page));
