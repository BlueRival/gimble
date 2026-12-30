// Packs both packages exactly as npm would publish them, installs the
// tarballs into a new empty project, and loads every entry point with import and with require.
// Fails when an entry point does not load, or when import and require export different names. It also runs the example
// of the website's overview page there, with mock packages around core, and compares what it prints with its comment.
// Run after `npm run build` and `npm run pointer`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { entryPoints, exampleOf, exportDifference } from './packed.mjs';

// The packages that the example uses beside core, each with the file of test/real/packages that takes its place.
const MOCKS = [
  ['express', 'express.mjs'],
  ['@gimble/express', 'gimble-express.mjs'],
  ['@gimble/hubspot', 'gimble-hubspot.mjs'],
  ['@gimble/storage-postgres', 'gimble-storage-postgres.mjs'],
];

const run = (command, args, cwd, { stderr = 'inherit', env = {} } = {}) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', stderr],
  });

// The first line of the error a child process wrote, which names what failed to load.
const firstErrorLine = (caught) => {
  const stderr = caught instanceof Error && 'stderr' in caught ? String(caught.stderr) : '';
  return stderr.split('\n').find((line) => /^\w*Error\b/.test(line)) ?? 'see the output above';
};

// The scratch directory is made here and removed at the end, so its path is checked to lie
// inside a temporary directory at least two levels below the root before anything is written or
// removed. It is outside the repository, so the installed tarballs cannot borrow the repository's
// node_modules. GitHub Actions names a deep temporary directory in RUNNER_TEMP; elsewhere the
// system's is used, and a TMPDIR deeper than /tmp can be given.
const base = realpathSync(process.env.RUNNER_TEMP ?? tmpdir());
if (base.split(path.sep).filter(Boolean).length < 2) {
  throw new Error(
    `The temporary directory ${base} is too close to the root of the disk. Set TMPDIR to a directory at least two levels deep.`,
  );
}
const scratch = realpathSync(mkdtempSync(path.join(base, 'gimble-packed-')));
if (!scratch.startsWith(`${base}${path.sep}`)) {
  throw new Error(`${scratch} is not inside ${base}.`);
}

// Loads one module both ways inside the project and prints the export names of each.
const LOADER = `
import { createRequire } from 'node:module';
const specifier = process.argv[2];
const result = { import: null, require: null };
if (process.argv[3] === 'true') result.import = Object.keys(await import(specifier));
if (process.argv[4] === 'true') result.require = Object.keys(createRequire(import.meta.url)(specifier));
console.log(JSON.stringify(result));
`;

// `gimble` and a connector must share one copy of core with the application: the same functions, not equal ones.
const SAME = `
for (const entry of ['', '/connector', '/testkit']) {
  const [short, core] = [await import('gimble' + entry), await import('@gimble/core' + entry)];
  const wrong = Object.keys(core).filter((name) => short[name] !== core[name]);
  if (wrong.length > 0) throw new Error('gimble' + entry + ' gives another ' + wrong.join(', ') + ' than @gimble/core');
}
`;

let failures = 0;
try {
  const root = process.cwd();
  const folders = [root, path.join(root, 'pointer')];
  const tarballs = path.join(scratch, 'tarballs');
  const project = path.join(scratch, 'project');
  mkdirSync(tarballs);
  mkdirSync(project);
  const packed = folders.map((folder) => {
    const args = ['pack', '--json', '--ignore-scripts', '--pack-destination', tarballs];
    const [result] = JSON.parse(run('npm', args, folder));
    return { name: result.name, file: path.join(tarballs, result.filename) };
  });
  writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'packed-check', private: true }));
  writeFileSync(path.join(project, 'load.mjs'), LOADER);
  writeFileSync(path.join(project, 'same.mjs'), SAME);
  const install = ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock'];
  run('npm', [...install, ...packed.map(({ file }) => file)], project);

  for (const { name } of packed) {
    const manifest = JSON.parse(readFileSync(path.join(project, 'node_modules', name, 'package.json'), 'utf8'));
    const entries = entryPoints(manifest.name, manifest.exports);
    const failuresBefore = failures;
    for (const entry of entries) {
      try {
        const args = ['load.mjs', entry.specifier, String(entry.import), String(entry.require)];
        const names = JSON.parse(run('node', args, project, { stderr: 'pipe' }));
        const difference =
          names.import !== null && names.require !== null ? exportDifference(names.import, names.require) : [];
        for (const line of difference) {
          console.error(`${entry.specifier}: ${line}.`);
          failures += 1;
        }
      } catch (caught) {
        console.error(`${entry.specifier} does not load from the installed tarball: ${firstErrorLine(caught)}`);
        failures += 1;
      }
    }
    const verdict = failures === failuresBefore ? 'load the same names with import and require' : 'have problems';
    console.log(`${manifest.name}@${manifest.version}: ${String(entries.length)} entry points ${verdict}.`);
  }
  try {
    run('node', ['same.mjs'], project, { stderr: 'pipe' });
    console.log('gimble and @gimble/core give the same functions.');
  } catch (caught) {
    console.error(firstErrorLine(caught));
    failures += 1;
  }
  const example = exampleOf(readFileSync(path.join(root, 'site/pages/overview/examples/contacts.md'), 'utf8'));
  writeFileSync(path.join(project, 'example.mjs'), example.code);
  for (const [name, file] of MOCKS) {
    const folder = path.join(project, 'node_modules', name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'package.json'),
      JSON.stringify({ name, version: '0.0.0', exports: './index.mjs' }),
    );
    copyFileSync(path.join(root, 'test/real/packages', file), path.join(folder, 'index.mjs'));
  }
  const settings = { GIMBLE_KEY: Buffer.alloc(32, 1).toString('base64'), HUBSPOT_TOKEN: 'token-1' };
  const printed = run('node', ['example.mjs'], project, { env: settings }).trim();
  if (printed === example.prints) {
    console.log('The example of the website prints what it says.');
  } else {
    console.error(`The example of the website says it prints ${example.prints}, and prints ${printed}.`);
    failures += 1;
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
if (failures > 0) {
  console.error(`${String(failures)} problems in the packed packages.`);
  process.exitCode = 1;
}
