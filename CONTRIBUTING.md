# Contributing to octoform

Thanks for taking the time to contribute.

## The one rule about the codebase

octoform must never know about a specific ecosystem, platform or convention.
If a contribution needs an `if (type === 'moodle-plugin')` or anything of the
shape `if (somethingSpecificToOneStack)`, that is a sign the configuration
model is missing a way to express what you need — fix the model, not the
code path.

A useful test: could someone using octoform for, say, a fleet of WordPress
plugin repositories adopt your change without reading its source? If the
answer depends on octoform recognizing WordPress, the change is in the wrong
place.

This is not a style preference. It is the reason a personal project and an
organization's fleet can both run the same binary with nothing but a
different YAML file, and it is the property most worth protecting here.

## Setting up

```bash
git clone https://github.com/hector-ae21/octoform.git
cd octoform
npm install
npm run build      # compiles src/ to dist/
npm run format     # formats code, tests, scripts, workflows and configuration
npm run format:check  # verifies formatting without changing files
npm run verify     # runs every deterministic local and package verification gate
npm test           # alias for the complete verification contract
npm run coverage   # runs the tests and checks what they cover against the floor
npm run typecheck  # type-checks without emitting
npm run api-docs   # refreshes the machine-readable public API reference
npm run reference-artifacts  # refreshes schema, CLI, capability and permission data
npm run audit:github-api  # compares reviewed REST and GraphQL contracts with GitHub
```

Node 22.13 or newer.

`npm run verify` is the canonical pre-PR command. It never rewrites tracked
files: formatting and generated references run in check mode, test and build
outputs are cleaned before compilation, and the package smoke suite works in a
temporary directory. The suite packs the real npm tarball, rejects development
or private files, installs it without lifecycle scripts, imports its public
entry point, loads a policy, produces a local plan, and executes CLI help.

Pull requests run this contract on Node 22, 24, and 26. Dependency restoration
uses `npm ci --ignore-scripts`, and the npm cache is keyed by the committed
lockfile. Every external GitHub Action is pinned to a complete commit SHA;
updates must review and replace both the SHA and its adjacent release label.
The protected version branch only creates the immutable version tag and starts
publication after the required pull-request check has passed, so the complete
suite is not repeated after merge or during publishing.

`npm run coverage` is separate from `npm run verify`, and pull requests run it
once, on Node 24, as a job `CI complete` requires. It runs the tests with Node's
own coverage over a source-mapped build, so the figures are for the TypeScript
files under `src/` and include the CLI processes the tests spawn. It fails under
the floor in [scripts/coverage-floor.json](scripts/coverage-floor.json), when a
floor is not a whole number, and when a source file is loaded by no test. When a
measure is two points or more above its floor it still passes, and advises
raising the floor, as a notice on the run in GitHub Actions. Lower a floor only
with a reason in the pull request.

The figures depend on the Node release: newer ones report about a point more of
lines, and branches vary by a tenth from run to run. When raising a floor, leave
it at a value that the Node releases in use all reach.

Security checks run independently from the deterministic test matrix.
Dependency review rejects pull requests that introduce a known vulnerability
of moderate or greater severity in any dependency scope. CodeQL analyzes
JavaScript, TypeScript, and GitHub Actions pull requests with the extended
security query suite and refreshes the default-branch baseline on its weekly
schedule. GitHub secret scanning and push protection remain enabled at
repository level.

`npm run verify:generated` downloads GitHub's contract and permission data at the
pinned commits, so it needs the network. `npm run audit:github-api` compares
against what GitHub publishes today and also requires `GITHUB_TOKEN`, for
read-only GraphQL introspection. The scheduled workflow runs it over GitHub's
REST contract, GraphQL mutations and the permissions of the implemented routes,
with the reviewed immutable baseline on the other side. On drift it writes a
report, fails, and opens or updates one issue in this repository, which it
closes once the contracts match again. The complete report is attached to the run
as the `github-api-drift-report` artifact, kept for 90 days. An issue body holds
65,536 characters at most, so a longer report is cut there, and the issue says so
and links the run. When the comparison itself cannot run it fails without
touching the issue. It never updates the baseline or calls a mutation it
compares.

`npm run benchmark` plans simulated estates of 1, 5 and 20 organizations with
10, 100 and 1,000 repositories over the fake GitHub of the tests, and prints the
requests, elapsed time and peak memory of each. It is not part of
`npm run verify`. Time and memory depend on the machine and include the fake;
the request counts are what `test/scale.test.ts` holds.

## Executables and container image

The release builds a single executable for each platform, with the Node.js
version written in `scripts/executable-node-version`
(`scripts/executable-node-version-linux` for the Linux ones), and attaches them
to the GitHub release, whose `SHA256SUMS` lists the references and then the
archives. Nothing is published when one of them fails. It then builds the
container image and pushes it to GitHub Container Registry and to Docker Hub,
which needs the repository secret `DOCKERHUB_TOKEN`.

To try the executable of your own system, use its version of Node.js, from
nodejs.org, and run `npm run build:executable` and `npm run test:executable`.
On Linux, `node scripts/verify-linux.mjs` also runs it, with Docker, on
distributions that have no added library.
To try the image, run `npm run build`, `docker build -t octoform .` and
`node scripts/verify-image.mjs octoform`. Both checks seal a secret against a
stand-in for GitHub that runs locally, so neither needs a token.

## Running the CLI locally

Create a local `octoform.yml` for an owner you control. Do not commit tokens,
private repository names, or account-specific policy data.

```bash
export GITHUB_TOKEN=...
npm run octoform -- audit --config octoform.yml
```

(`npm run octoform --` forwards arguments to `node bin/octoform.js`, which
runs against `dist/`, so `npm run build` first if you have not already.)

## Live test

Before a release, a maintainer checks against real GitHub that what octoform
writes is what GitHub stores. It writes to an organization you own, so run it
only there, with a token that can administer it:

```bash
export GITHUB_TOKEN=...
npm run live-test -- --owner example-org --repo octoform-live-test \
  --confirm example-org/octoform-live-test --report live-report.md
```

Create the repository first, with a README so that it has one branch to
protect. Its name has to contain `live-test`, and the run is refused when it
holds another branch, a protected branch, environments, rulesets, variables or
labels beyond GitHub's defaults, or when the organization already has a
resource named `octoform-live-test`.

The suite creates no repository and invites or removes nobody. It reads the
organization and all its repositories, applies its policies through the built
CLI, removes what it created, restores what it changed, also after a failure or
Ctrl+C, and reads everything again. It exits with 1 when a phase fails, when
something could not be cleaned up, or when the two readings differ. Changes
still pending after an apply are planned again after 5, 10 and 20 seconds, since
GitHub can answer with the old value just after a write; the report says when a
step needed that. `--only <phase>` runs one of `create`, `update`,
`saved-plan`, `organization-actions`, `remove` or `restore`. Do not change the
organization while it runs.

## Project layout

```
src/
  config/     the configuration model: types, loading, imports, precedence
  github/     reading GitHub and carrying out changes
  transports/ how requests reach GitHub: client, credential, pagination, GraphQL
  core/       the diff engine (plan), pure logic, no I/O
  commands/   what the CLI commands do, composed from the above; the member
              commands send their one request from here
  report/     turning a list of changes into readable output
  cli.ts      argument parsing and dispatch
  index.ts    the programmatic entry point
test/         mirrors src/, one level up — see below
reference/    generated and reviewed machine-readable project artifacts
```

Tests live in `test/`, not next to the source files. `src/` is what gets
published; test files have no business shipping inside it.

`test/contract.test.ts` compares the generated references and the codes with what
`test/fixtures/contract/1.0/` records, and fails on a change that would break
someone who depends on them. After a compatible addition, record it again with
`UPDATE_CONTRACT=1 npm run test:unit`; a breaking change that is meant goes in
`accepted.json` there, with its path and the reason.

## Source documentation policy

Authored comments in `src/`, `bin/`, and `scripts/` must be valid TSDoc blocks
written as `/** ... */`. Use them to document a declaration's public contract,
parameters, results, errors, or constraints. Put behavioral evidence in tests
and customer guidance or architectural rationale in the versioned
[documentation repository](https://github.com/hector-ae21/octoform-docs).

Line comments, ordinary block comments, disabled code, narration, TODO prose,
and references to private planning material are rejected automatically. The
allowlist for compiler, linter, and instrumentation comment directives is
currently empty. The check reads the files Git tracks or would track, so what
`.gitignore` excludes is not checked. A shebang is executable syntax rather than a comment and is
the only non-TSDoc marker present in shipped code.

The supported programmatic surface is exported from `src/index.ts`. TypeDoc
validates that every exported declaration is documented and generates
`reference/api.json`; do not edit that artifact by hand. `npm test` regenerates
it in a temporary directory and fails when the committed copy is stale.

The configuration schema is derived from `Config`, while terminal help and
`reference/cli.json` share `src/cli-contract.ts`. The capability source
classifies every implemented GitHub route and generates both capability and
permission registers. The fine-grained permissions of each route come from
GitHub's own data: `reference/github-permissions.json` is its reduction to the
implemented routes, read from the `github/docs` commit and SHA-256 pinned under
`permissionSource` in `reference/github-api-surface.config.json`, and used under
CC-BY-4.0. After implementing a route or moving the pin, run
`npm run permission-snapshot`. A route that states anything else, or that GitHub
does not list and `unlistedRoutes` gives no reason for, fails the generator.
`npm run reference-artifacts` refreshes these files and
their `SHA256SUMS`; `npm test` rejects stale output, incomplete route coverage,
absolute filesystem paths, and recognizable credential material.

## Making a change

1. Branch as `type/short-description` — `feat/`, `fix/`, `docs/`, `refactor/`,
   `test/`, `chore/`, `ci/`.
2. Commit with [Conventional Commits](https://www.conventionalcommits.org):
   a type, an optional scope, an imperative summary, and a body that explains
   *why* when it is not obvious from the diff.
3. Add or update tests. `core/` and `config/` are pure functions with no
   network calls — most new behavior belongs there and should be tested
   there, not by hitting the real API.
4. Changes to customer-facing documentation and validated examples belong in
   [octoform-docs](https://github.com/hector-ae21/octoform-docs). Run every
   example against an account you control, then replace owners and repository
   names with placeholders before proposing it. Changes to behavior must update
   the application and documentation in coordinated pull requests.
5. Update [CHANGELOG.md](CHANGELOG.md) under `[Unreleased]` if the change is
   visible to a user of the CLI or the library. A change that breaks something
   listed in [what stays the same in `1.x`](docs/compatibility.md) waits for the
   next major version.
6. Open a pull request against the highest `vMAJOR.x` branch — `v1.x` today,
   which is also the default branch, so the pre-filled base is already the
   right one. There is no `develop`. While a version made of several changes is
   being prepared, a `release/X.Y.Z` branch collects them instead, and one pull
   request brings it into `vMAJOR.x`. Merging a new version there tags it and
   publishes it. An older `vMAJOR.x` branch takes
   security fixes only; see [SECURITY.md](.github/SECURITY.md) for what that
   scheme means.

## Reporting a security issue

See [SECURITY.md](.github/SECURITY.md) — please do not open a public issue
for a vulnerability.

## Code of conduct

Participation in this project is governed by the
[Code of Conduct](CODE_OF_CONDUCT.md).
