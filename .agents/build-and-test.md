# Build, packaging and tests

## 1. Toolchain

- Development, the build, lint and the metrics run on Node.js 26, which `.nvmrc` names. The published packages
  support every Node.js line the Node.js project still maintains (https://github.com/nodejs/Release): 22, 24 and
  26 on 2026-12-19. `engines` is `^22.12.0 || ^24.0.0 || >=26.0.0`: 22.12.0 is the oldest release of 22 that
  vitest supports, so every release `engines` allows can be tested. CI runs the build, the tests and the examples
  on the oldest allowed release and the latest release of each line, on Linux x64 only: no code depends on the
  operating system or processor (checklist F6; the versions are in `.github/pipeline.json`). A line is added when
  it is released and dropped at its end of life.
- `@types/node` follows the major version of the oldest supported line, so the compiler flags any Node feature
  newer than that line.
- One package at the root, without workspaces, and one `package-lock.json`.
- TypeScript, compiled by `tsc` only. No bundler.

## 2. Dependencies

Runtime (published packages):

| Package  | Used by                                           | Why                             |
| -------- | ------------------------------------------------- | ------------------------------- |
| `zod` ^4 | core (dependency), connectors (peer through core) | Schemas and runtime validation. |

Development (root `devDependencies`):

| Package                         | Why                                                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript`                    | Compiler.                                                                                                                               |
| `vitest`, `@vitest/coverage-v8` | Tests and coverage.                                                                                                                     |
| `fast-check`                    | Property tests of every function that reads input from outside (checklist E11).                                                         |
| `oxlint`, `oxlint-tsgolint`     | Lint, including the rules in section 5. The second one runs the rules that read types.                                                  |
| `prettier`                      | Formatting, checked by `npm run lint`.                                                                                                  |
| `@types/node`                   | Node types.                                                                                                                             |
| `publint`                       | Checks package.json and exports of each built package.                                                                                  |
| `@arethetypeswrong/cli`         | Checks types resolve for ESM and CommonJS consumers.                                                                                    |
| The connector packages          | `npm run crms` writes the table on `site/pages/crms` from what each one declares, and a test fails when the two differ.                 |
| `yaml`, `zod`                   | `scripts/site.mjs` checks `site/` against the website's folder format, with the YAML parser and schema library the website itself uses. |

A dependency that a requirement of the project needs may be added in the change that needs it, as a row in this
table, when it installs into the repo only. Any other addition, a replacement, and an upgrade across a major version
need the owner's approval first. No mock HTTP library: tests use the testkit's mock fetch.

## 3. Package layout and output

The package:

```
package.json
tsconfig.json          extends tsconfig.base.json; type checks src and test, writes nothing
tsconfig.esm.json      builds src into dist/esm
tsconfig.cjs.json      extends tsconfig.esm.json: module CommonJS, outDir dist/cjs
src/
test/
dist/                  build output, not committed
  esm/                 ES modules and .d.ts
  cjs/                 CommonJS and .d.ts, plus package.json {"type":"commonjs"}
```

`package.json` of a published package:

```json
{
  "type": "module",
  "main": "./dist/cjs/index.js",
  "types": "./dist/cjs/index.d.ts",
  "exports": {
    ".": {
      "import": { "types": "./dist/esm/index.d.ts", "default": "./dist/esm/index.js" },
      "require": { "types": "./dist/cjs/index.d.ts", "default": "./dist/cjs/index.js" }
    }
  },
  "homepage": "https://bluerival.com/oss/gimble",
  "repository": { "type": "git", "url": "git+https://github.com/BlueRival/gimble.git" },
  "bugs": { "url": "https://github.com/BlueRival/gimble/issues" },
  "license": "Apache-2.0",
  "files": ["dist", "src", "README.md", "LICENSE", "NOTICE"],
  "sideEffects": false
}
```

`homepage` is the page of that package: `https://bluerival.com/oss/gimble` for core, and
a part of a page, under the package's name without the scope, for every other package:

- Connectors and web frameworks are on `https://bluerival.com/oss/gimble/crms`, such as `crms#hubspot`.
- Databases are on `https://bluerival.com/oss/gimble/core`, such as `core#storage-postgres`.

`https://bluerival.com/oss/gimble/client` describes the client. It is the page of no package.

Core has a second entry `./connector` for the connector contract, so hosts do not see connector-only exports in
autocomplete.

The build is two `tsc` runs plus writing `dist/cjs/package.json`. A small Node script in `scripts/` does
the last step; no extra dependency.

## 4. TypeScript configuration

`tsconfig.base.json`: `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
`noPropertyAccessFromIndexSignature`, `noFallthroughCasesInSwitch`, `useUnknownInCatchVariables`, `isolatedModules`,
`verbatimModuleSyntax` (off in the CommonJS build, which forbids it), `noImplicitReturns`, `noUnusedLocals`,
`noUnusedParameters`, `declaration`, `declarationMap`, `sourceMap`, `target` ES2025, `lib` ES2025. `fetch` comes from
the globals of `@types/node`, not from DOM types. ESM build: `module` and `moduleResolution` `NodeNext`. Source files
import with `.js` extensions.

## 5. Lint rules

`npm run lint` runs the Prettier check, oxlint with no warnings allowed, a check that no comment switches a lint rule
off (`scripts/check-suppressions.mjs`), the type check, and the ASCII check. `npm run format` rewrites
every file to the Prettier style (`.prettierrc.json`: single quotes, 120 columns); recorded fixtures and `site/` are
left as they are (`.prettierignore`). An exception to a rule is an entry in `.oxlintrc.json`, with its reason beside it.
Tests alone may use `@ts-expect-error` with its reason, for the examples of wrong use that E9 asks for.

The linter is oxlint because it supports the latest TypeScript (checklist E7 and E9). gimble's own rules are in
`lint-rules/`, and oxlint loads them as a plugin. In the patterns of `no-restricted-imports`, `*` stops at a `/` and
`**` does not.

`.githooks/pre-commit` runs `npm run lint` before each commit (checklist E13). `npm install` turns it on for the
clone with its `prepare` script, which sets `core.hooksPath`; it needs no dependency. The formatter joins the hook
when one is approved (#14).

- The rules of typescript-eslint's `strict-type-checked` and `stylistic-type-checked`, listed by name, and oxlint's
  `correctness` category.
- `no-explicit-any`, `consistent-type-assertions` with `assertionStyle: never`, `no-non-null-assertion`: error.
- `method-signature-style: property`: a function member of an interface is a property, so destructuring it is safe.
  `consistent-type-definitions: interface`.
- Local rules `gimble/no-unknown` (the `unknown` type, outside an allowlist of files and caught values) and
  `gimble/injected-only` (`Date.now()`, `new Date()`, `Math.random()`), and `no-restricted-globals` for the other
  globals that are injected (timers, fetch, process), outside the edge file that wraps them.
- Size and complexity, the same for every file: `complexity` 8, `max-lines-per-function` 30, `max-statements` 15,
  `max-depth` 3, `max-nested-callbacks` 2, `max-params` 3, `max-lines` 500, and the local rule
  `gimble/max-line-length` 120. Cognitive complexity is not measured.
- A local rule `gimble/no-recursion` in `lint-rules/`: reports every function that can call itself through calls
  in the same file, directly, through `this.<name>`, or through a cycle of other functions. Names are resolved by
  scope. A callback passed to `then`, `catch`, `finally`, `addEventListener` or a timer runs later from the event loop
  and does not count; neither does a function that is returned or stored. Recursion across files is an import cycle.
- A local rule `gimble/no-vendor-name`: a string or template in the source of core or a connector may not contain a
  vendor's name, because such text can reach the client. Comments and identifiers may. The files with the profile
  and the ways to sign in name the CRM on purpose and are left out. A message says "this CRM" instead.
- `no-restricted-imports`: core may not import any connector; nothing imports a package's inner paths, only its
  published entry points (`@gimble/core`, `@gimble/core/connector`, `@gimble/<name>`).
- Tests differ in four rules: `max-lines-per-function` is off, `max-nested-callbacks` is 4, `require-await` is off
  (mocks implement async contracts with plain values), and `no-unsafe-assignment` and `no-unsafe-argument` are off
  (the matchers of vitest are typed `any`, and tests pass input of the wrong type on purpose). Type tests in
  `test/types/` also allow lines written to fail the type check.
- A check that every tracked file except `package-lock.json` is ASCII: `scripts/check-ascii.mjs`.

## 6. Tests

Layers:

1. Unit tests next to each module's concern, in `test/unit/`. Pure functions with plain values; runtime parts with the
   mock fetch and the fake clock. Examples: decimal conversion, custom field checks, search normalizers, cursor
   encoding, retry delay computation, limiter window math, refresh coordination with a mock `update`, sign-in and upkeep with a storage in memory, each mapper with
   each fixture.
2. Contract tests in `test/contract/`: an application that uses `createCore` with the testkit's fake connector, a storage in memory
   and a mock transport; the testkit's checks on the real core; the generator's 1000-seed sweep against the unified write schemas. Each real connector runs
   `runConnectorContract` with its fixtures in its own repository. A test that runs real pieces together, with no
   mock between them, is a contract test.
   Type tests in `test/types/` are compiled by `npm run lint`, never run: `model.ts` checks the inferred types of the
   model, and `api.ts` holds wrong uses of the public API. Each line of wrong use follows `@ts-expect-error <why>`, so
   the type check fails when a marked line compiles, and any other error fails it too.
3. Package tests: `npm run check:package` runs publint and Are The Types Wrong on each built package, then
   `npm run check:maps` (every source a packed source map names is a file in the same package, so debuggers and
   editors that follow a map find the TypeScript source), then `npm run check:packed`: each published package is
   packed as npm would publish it, the tarballs are installed into a new empty project, and every entry point in
   `exports` must load with `import` and with `require` and give the same export names both ways. The example
   of the website's overview page runs in that project too, with the newest releases of `@gimble/express` and
   `@gimble/hubspot` that take the packed core, and a mock network (`test/real/network.mjs`). Core is given the released
   `@gimble/storage-postgres`, and the example runs with a mock of it, since it needs a database.
   `test/real/released.json` names the oldest release of each that is made for the contract in this repository. A change
   that breaks the contract raises those to the versions that will be released for it. Until those are on npm the
   check says so and uses the mocks in `test/real/packages/`; after that it uses the releases by itself. Then `npm run check:examples`: the three `examples/`
   projects import the built packages through their published entry
   points (strict TypeScript compile with library checks on, `node` ESM run, `node` CommonJS run).
4. Each storage package runs `storageChecks` against a real database, and each transport package runs `transportChecks`
   against its real web framework, in their own repositories and in CI. Those are no vendors.

No test calls a CRM vendor, in any repository. Every vendor answer in a test is a mock, written from the vendor's
documentation or from a call made by hand to a sandbox (`connector-contract.md` section 9, `source`). Such a call is made
only for what the documentation does not say, and its answer is written in the connector's decisions.

Required cases for refresh coordination (core), each with a fake clock and a mock `update` that runs one at a time:

- two concurrent calls on one `Crm` cause one vendor refresh;
- two `Crm`s of one connection with the same `update` cause one vendor refresh;
- `update` throwing after the vendor issued a token returns `unavailable`, and the next call saves that token before it
  sends anything and without a second refresh;
- `update` running `work` twice causes one vendor refresh;
- stored credentials with another `authorizationId` win over the ones in memory; a lower `revision` never does;
- `invalid_grant` returns `auth_required`, and later calls return it without a vendor call;
- an API key grant never refreshes, and a `401` on it returns `auth_required`.

Required cases for sign-in and connections (core):

- a sign-in in the browser ends with a connection that works; a key does so without a browser;
- another user at the start or at the return, an expired sign-in, and a `state` core did not make end or refuse the
  sign-in, and the code is not used;
- a code is used once, also when the browser comes back twice at the same time;
- the credentials from before work until the new sign-in is finished, and stay when it fails;
- a stored secret that was cut short, changed, or moved to another record does not open;
- an id that is not there, or belongs to another connector, throws `UsageError`;
- when the CRM no longer accepts the credentials, the call and every later `connect` throw `CredentialsError` until
  somebody signs in again;
- `core.stop()` during a data call returns `aborted`; during a refresh it waits until the new token is stored;
- one record is worked on by one process at a time, and by another one after the first process stopped;
- two connections through one connector, with different versions, each use their own version.

Required cases for fields (core):

- every `FieldType` value passes against a matching definition and fails against every other type;
- an `enum` value with an inactive option passes on read and fails on write; an unknown option fails both;
- a write naming an unknown key or a read-only field fails with the key in the issue path;
- the field cache serves a second call without a connector call, expires after 10 minutes on the fake clock,
  and is dropped after a vendor "unknown field" error;
- a value that fails against cached definitions is checked once more against fresh ones: it passes when an admin added
  the field or option, and fails after exactly one reload when nothing changed;
- the search normalizers on their edge cases: mixed case email, phone with country code and punctuation, domain with
  scheme, `www.` and a trailing slash, name with surrounding spaces.

Required cases for the host check: an exact host, a `*.` suffix match, the bare domain against a `*.` suffix (refused),
a look-alike host (`api.example.com.evil.test`), `http:`, and a URL with user info.

Speed: the whole `npm test` stays under 10 seconds on a laptop; any single test over 100 ms is a defect. No real
timers, network or file system writes in unit tests. Test files share their modules (`isolate: false` in
`vitest.config.mts`), so each worker builds the schemas once in place of once per file. That is safe because the library
keeps no module state and no test mocks a module or replaces a global; a test that must do either changes this first.

Coverage: `npm test` fails below 90 percent of lines, branches, functions or statements, in core with its testkit and in
every connector. That is a floor, not a ratchet.

## 7. Metrics

`.github/metrics.json` holds the coverage, the run time of the tests, the lint problems, the known
vulnerabilities, and the unpacked size of the package with its ceiling. `npm run metrics` measures them and writes the
file; it is committed with the change that moved a number.

- CI fails when the package is above its size ceiling (`.github/scripts/metrics.mts check`). It reports the coverage, the
  test time and the size, and compares neither coverage nor test time with the file.
- The size ceiling comes from the comparable packages that the file names.

## 8. CI

`.github/workflows/release.yml` calls the shared workflow of the organization, `BlueRival/.github-oss`, pinned to a
commit. `.github/pipeline.json` holds what is different here: the commands of the checks, the Node.js releases the tests
run on, how the packages are built, and the real run that installs both into an empty project. A change to the shared
workflow is made in its own repository.

Every action is pinned to a commit SHA. Pull request checks get no secrets.

## 9. Release

`@gimble/core` and `gimble` hold one version. Below 0.1.0 every change scope raises the patch number; from 0.1.0 on,
`revision` raises the patch, `minor` the minor and `major` the major. A major release needs the owner's explicit approval
on its pull request.

Every merge into `main` is a release, made by the release queue of the shared workflow, one pull request at a time:

- Someone who may do so (`CONTRIBUTING.md`, "How a change is merged") approves the pull request's head commit with a
  review, adds the label `release`, or runs the queue by hand for it
  (`gh workflow run release.yml -f pull_request=<number>`). `.github/workflows/approval.yml` rings the queue and holds no
  token.
- The queue puts the branch on top of `main`, adds one commit by the release bot with the version and the change log
  entries, waits for the required checks and merges.
- The merge gets the tag `v<version>`. The run on that tag builds both packages, runs them for real, publishes
  `@gimble/core` and then `gimble` with npm trusted publishing and provenance, creates the GitHub release, and asks
  bluerival.com to deploy.

The steps to check a release are in `.agents/procedures.md`, section 4.

## 10. Documentation

- Root `README.md`: the README of the `@gimble/core` package, laid out as the OSS standard's C16 requires, with every link
  and picture as a full `https://` address. Packing `@gimble/core` copies it into the package (`prepack`), so it is
  written in one place and shown on both GitHub and npm. A connector list with a capability table generated from each
  connector version's features (`npm run docs:capabilities`) joins it once a connector is on npm.
- Each connector's `README.md`: app registration steps at the vendor, connector options, scopes, limits, known gaps.
- TSDoc on every public export.
