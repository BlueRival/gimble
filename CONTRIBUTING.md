# Contributing to Gimble

Thank you for helping. This page says how to build and test Gimble and how a change reaches a release.

## Before you start

- Open an issue, or comment on an open one, before you start on a change. Say what is wrong or wanted.
- Report a vulnerability privately, never in an issue: see [SECURITY.md](SECURITY.md).
- Read [AGENTS.md](AGENTS.md). It holds the rules for every change, and points to the design in `.agents/`.

## Build and test

You need the Node.js version in `.nvmrc`.

| Command                 | What it does                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm ci`                | Installs the dependencies into the repository.                                                                  |
| `npm run build`         | Builds every package: ESM, CommonJS and declarations.                                                           |
| `npm test`              | Runs the unit and contract tests of every package.                                                              |
| `npm run lint`          | Runs oxlint and the type check.                                                                                 |
| `npm run check:package` | Checks every built package and the `examples/` projects.                                                        |
| `npm run metrics`       | Measures coverage, test count, test time, lint problems and stray files, and compares them with `metrics.json`. |

Write the test first, see it fail, then make it pass. Tests use no network and no real timers.
A change may not make any metric in `metrics.json` worse.

## Open a pull request

- One issue, one branch, one pull request into `main`. Its description says `Closes #<number>`.
- Documentation changes go in the same pull request as the code they describe.
- Fill in every section of the pull request template.
- Every check must pass.

### Change scope

The pull request says, in exactly one line, how big the change is for users:

- `change_scope: revision`: a fix, or a change users do not notice.
- `change_scope: minor`: a new feature that keeps existing code working.
- `change_scope: major`: a change that can break existing code. A major release needs the maintainer's
  approval on that pull request.

### Change log

The change log section lists what a user of the packages would notice, one entry per line. A change with nothing
for users has one entry that starts with `Internal:`. The change log of each release is written from these entries.

## How a change is merged

Every merge into `main` is a release. Who may approve a pull request depends on the role:

| Role               | Who                                                                            | May open a pull request on      | May approve                                                                            |
| ------------------ | ------------------------------------------------------------------------------ | ------------------------------- | -------------------------------------------------------------------------------------- |
| Owner or admin     | The organization's admins                                                      | Anything                        | Anything: their own work, internal work, and work from the public or an unknown source |
| Release manager    | Some people, and a personal AI agent directed by an owner or a release manager | Anything                        | Their own work and internal work. Never work from the public or an unknown source      |
| Internal developer | The organization's other engineers                                             | Private and public repositories | Nothing                                                                                |
| Public developer   | Everyone else                                                                  | Public repositories             | Nothing                                                                                |

- An approval is an approving review, or the label `release`. It counts for the current head commit only: a push after it
  needs a new approval. Passing checks alone never merge anything.
- Owners and release managers approve their own finished work with the label `release`, without asking anyone. GitHub does
  not let an author review their own pull request.
- A pull request from the public waits for an owner. A release manager or an AI agent reviews it and comments, and never
  approves, labels or merges it.
- A pull request from Dependabot is internal work. Whoever approves it first checks that only versions change, and that
  each pinned commit is the one of its release.
- The release queue accepts an approval only from an account that has the admin role in this repository. An AI agent works
  through the account of the person who directs it.

Nobody bypasses a test, in any role:

- Nothing merges into `main` past a required test that failed, was skipped or did not run. Only an owner approves skipping
  a test, or an exception to one, case by case, on the pull request.
- The release tests that a merge to `main` starts are never disabled or bypassed, not even by an owner. The one exception
  is a stuck release, or a circular dependency that cannot be solved with the test on. An owner approves that one case.
