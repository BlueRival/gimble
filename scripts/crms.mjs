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

const configured = (connector) => {
  for (const options of samples) {
    try {
      return connector.configure(options);
    } catch {
      // The next sample may be what this connector takes.
    }
  }
  throw new Error(`${connector.manifest.displayName} takes none of the sample options in scripts/crms.mjs.`);
};

// The operations are the methods a connector has, and only one of them has a name of two words.
const operationsOf = (handler) => Object.keys(handler).map((name) => (name === 'listDeleted' ? 'list_deleted' : name));

const declared = ({ connector, anchor }) => {
  const { versions, defaultVersion, changes } = configured(connector);
  const { features, objects } = versions[defaultVersion];
  const both = Object.entries(objects).map(([type, handler]) => [
    type,
    { ...features[type], operations: operationsOf(handler) },
  ]);
  return {
    anchor,
    name: connector.manifest.displayName,
    objects: Object.fromEntries(both),
    changes: changes?.supports,
  };
};

const connectorIn = (exports) => Object.values(exports).find((value) => value?.manifest !== undefined);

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
      .map(async (each) => ({ anchor: each.anchor, connector: connectorIn(await import(each.package)) })),
  );
  return crmTable(found.map(declared));
};

/** The page as it should be, from the page as it is. */
export const currentPage = async (page) => withParts(page, await currentParts(page));
