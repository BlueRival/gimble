// Writes pointer/package.json, pointer/LICENSE and pointer/NOTICE. The package `gimble` holds no code: each file in pointer/ passes on
// one entry point of @gimble/core. Its manifest is made from package.json, so both have one version, and `gimble`
// depends on that same version.

import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const main = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const fileOf = (entry) => (entry === '.' ? 'index' : entry.slice(2));
const entries = Object.keys(main.exports);
const conditions = (file) => ({
  import: { types: `./${file}.d.mts`, default: `./${file}.mjs` },
  require: { types: `./${file}.d.cts`, default: `./${file}.cjs` },
});
const { version, type, keywords, bugs, license, author, publishConfig, sideEffects, engines } = main;

const pointer = {
  name: 'gimble',
  version,
  type,
  description: `One TypeScript interface for many CRM systems. The short name of ${main.name}.`,
  keywords,
  homepage: 'https://bluerival.com/oss/gimble',
  repository: { ...main.repository, directory: 'pointer' },
  bugs,
  license,
  author,
  main: './index.cjs',
  types: './index.d.cts',
  typesVersions: {
    '*': Object.fromEntries(
      entries.filter((entry) => entry !== '.').map((entry) => [fileOf(entry), [`./${fileOf(entry)}.d.cts`]]),
    ),
  },
  exports: Object.fromEntries(entries.map((entry) => [entry, conditions(fileOf(entry))])),
  files: ['*.mjs', '*.cjs', '*.d.mts', '*.d.cts', 'README.md', 'LICENSE', 'NOTICE'],
  publishConfig,
  sideEffects,
  engines,
  dependencies: { [main.name]: `^${version}` },
};

writeFileSync(path.join(root, 'pointer/package.json'), `${JSON.stringify(pointer, null, 2)}\n`);
for (const file of ['LICENSE', 'NOTICE']) copyFileSync(path.join(root, file), path.join(root, 'pointer', file));
