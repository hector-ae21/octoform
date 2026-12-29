---
title: Reference
description: Audited behavior, public programmatic exports, and GitHub API coverage for Octoform 1.x.
nav: Reference overview
---

Reference pages describe the Octoform `1.x` contract. Guides explain how to
operate it; this section records the contract, patch availability, and
evidence.

## Product contract

<!-- cards -->

- **[Configuration](../configuration/index.md)**

  <a id="configuration"></a>
  Every accepted field, precedence rule, observation boundary, plan result,
  endpoint mapping, recovery path, and unsupported case.

  [Browse configuration](../configuration/index.md)

- **[Command line](../commands/index.md)**

  <a id="command-line"></a>
  Read/write boundaries, options, selection, confirmation, output, partial
  failure, authentication, and exit codes.

  [Browse CLI commands](../commands/index.md)

- **[Audited evidence](v0.3.1-baseline.md)**

  <a id="audited-evidence"></a>
  Published package contents, confirmed implementation behavior, permissions,
  limitations, and the reviewed GitHub API disposition register.

  [Open the 0.3.1 baseline](v0.3.1-baseline.md)

<!-- /cards -->

The [GitHub API surface register](github-api-surface.md) records relevant REST
and GraphQL operations. Its [machine-readable source](../../_assets/reference/github-api-surface.json)
contains the complete generated operation data.

## Programmatic API

The package root exports the same building blocks used by the CLI:

| Area | Exports |
| --- | --- |
| Configuration | `loadConfig`, `resolvePolicy`, `repoType`, `isManaged`, `UNREADABLE` |
| Observation | `createClient`, `listRepos`, `getRepoDetail`, `readRepoFile` |
| Organization | `getOrganizationDetail`, `readTeams`, `readOrganizationPeople` |
| Planning | `planRepo`, `planOrganization`, `plan`, `summarizePlan` |
| Classification | `classifyRepo`, `pathsUsedBy`, `classify` |
| Apply | `applyRepoChanges`, `applyOrganizationChanges`, `applyPropertyValues`, `propertiesSync` |
| Membership | `inviteMember`, `removeMember`, `convertMember` |
| Inspection | `inspectConfig`, `inspectCapabilities`, `inspectMembers` |
| Starting configuration | `initConfig` |
| Saved plans | `savePlan`, `applySavedPlan`, `buildPlanArtifact`, `readPlanArtifact`, `verifyPlanArtifact` |
| Reporting | `formatChange`, `groupByRepo`, `printable`, `audit` |
| Types | Configuration, organization, repository, change and owner-kind types |

That table names the entry point of each area rather than every export.
[Library API](api.md) describes every function, class and constant, and the
[TypeDoc JSON reference][typedoc] published with each release lists every type.

Prefer the CLI unless an integration already owns authentication, complete
repository observation, output, and error handling. The latest verified `1.x`
version publishes that reference and checksummed configuration, CLI, capability,
permission, and API manifests.

## Compatibility notes

- Runtime: Node.js `22` or newer.
- Package format: ESM.
- Machine-readable CLI output: `--format json` on every command, with
  `schemaVersion: 2` and [stable codes](codes.md).
- Exit codes: six frozen classes, documented in the
  [execution contract](../commands/execution-contract.md#exit-codes).
- REST API version header: `2026-03-10`, sent on every request.
- GraphQL transport: used to read and write four repository settings, and to
  write `features.discussions`; requested only when a policy manages one of
  them.
- Documentation edition: `1.x`; checked with Octoform `1.6.1`.

## What changed in `1.6.1`

Only the links changed: they point to the documentation at <https://docs.harrechea.dev/octoform/>. The library is the same.

## What changed in `1.6.0`

Only the command line changed: without arguments it [prints its help](../commands/execution-contract.md#exit-codes) and
exits `0`. The library is the same.

## What changed in `1.5.2`

With `write`, `migrateConfig` now throws `ConfigError` with `run.refused`, and writes nothing, when `git` cannot be
run or fails. See [`config migrate`](../commands/config.md#config-migrate).

## What changed in `1.5.1`

Only the [executables](../getting-started/installation.md#linux-executables) changed: the Linux ones no longer need
`libatomic`. The library is the same.

## What changed in `1.5.0`

The library did not change. Octoform can also be [run without Node.js](../getting-started/installation.md).

## What changed in `1.4.0`

The configuration takes [`security.dependabot_runner`](../configuration/security-settings.md#dependabot-runner),
[`security.ai_scan`](../configuration/security-settings.md#ai-scans) and
[`organization.security.ai_scan`](../configuration/organization-security.md#ai-scans). The package exports their
types, and the warning `ai-scan.credits` is new.

## What changed in `1.3.2`

`plan`, `apply`, `savePlan` and `applySavedPlan` throw `ConfigError` for a `concurrency` that is not a positive
integer, before anything is asked of GitHub. The package now exports [`StoppedError` and
`RateLimitError`](api.md#errors).

## What changed in `1.3.1`

A client from `createClient` refuses, without sending it, a request whose resolved path differs from the written
one, as with a name that is `..`. See [names and paths](../configuration/index.md#names-and-paths).

## What changed in `1.3.0`

`savePlan` and `applySavedPlan` do what [`plan --out`](../commands/plan.md#saving-a-plan) and
[`apply --plan`](../commands/apply.md) do, with the same checks:

```ts
import { applySavedPlan, createClient, savePlan } from '@hector21/octoform';

const client = createClient(token);
const { owners } = await savePlan(client, 'octoform.yml', 'plan.json');

// After somebody approved plan.json:
const result = await applySavedPlan(client, 'plan.json', { yes: true });
```

- They print nothing and ask nothing, unless you give `io`.
- Without `yes` or `io`, `applySavedPlan` applies nothing. Destructive changes also need `allowDestructive`.
- `result.status` is the exit code that `apply --plan` would end with.

## What changed in `1.1.0`

- **Init.** `initConfig` writes a configuration from what an account already has.

## What changed in `1.0.0`

For programmatic callers:

- **Removed.** The sixteen exports that were deprecated in `0.6.0`, and the types `Applicability`,
  `MergeSemantics`, `PlanLimits`, `RepoSelector` and `SemanticsEntry`. The
  [update procedure](../releases/updating.md#updating-to-100) says what to use instead.
- **Refused token.** Once GitHub refuses a token that worked, the client sends nothing more. Create a new
  client with a valid token.
- **Stable.** The package root keeps its names and arguments in every `1.x`. See
  [what stays the same](../releases/compatibility.md).

## What changed in `0.9.0`

For programmatic callers:

- **Edit.** `edit` changes one key of a configuration file and applies the changes that causes. It takes the
  path of the file, the account and the request, and it asks unless `yes` is given.
- **Reading.** `getRepoDetail`, when it is given a policy, leaves out the security settings with an
  endpoint of their own that the policy does not declare.
- **Validation.** Loading a configuration refuses a value of the wrong type.

## What changed in `0.8.0`

For programmatic callers:

- **Members.** `removeMember` and `convertMember` need `allowDestructive` beside `yes`.
- **Types.** The package exports the types of the operations, Copilot code review and the pull
  request cap.

## What changed in `0.7.0`

No exported function changed its arguments. For programmatic callers:

- **Risk.** A change can have the risk `cost`. It is authorized like a destructive one.
- **Blocked at apply time.** `apply` can block a change that the plan did not, with the code
  `secret.unavailable`, when the variable of a secret is missing.
- **Types.** The package exports the types of secrets, webhooks, autolinks, deploy keys, Pages,
  Dependabot access, code scanning and organization security.

## What changed in `0.6.0`

These are the changes for programmatic callers. The
[update procedure](../releases/updating-0.x.md#updating-to-060) covers the command line.

- **Output.** `OutputEnvelope` is now `CliOutput`, and the types of each result are
  exported. `ERROR_CODES`, `BLOCKED_CODES` and `WARNING_CODES` list the codes.
- **Changes.** A blocked change always has `blockedCode`, and one with a warning
  `warningCode`.
- **Authorization.** `apply`, `classify` and `propertiesSync` take `yes`; `apply` takes
  `allowDestructive` too, and returns `outcomes`, `declined` and `refused`.
- **Client.** `createClient` takes `ClientOptions`. It repeats failed reads and waits out
  short rate limits.
- **Identity.** `authenticatedLogin` returns the bot account of a GitHub App.
- **Structure built by hand.** `planRepo` blocks a file without `seedFiles`, and a team that
  loses `admin` without `teamReach`.
- **Deprecated.** Sixteen exports that served the internals of a plan. They still work, and
  the [TypeDoc reference][typedoc] names what replaces each one.

## What changed in `0.5.2`

`0.5.2` is a corrective release. No exported function changed its arguments and
no exported type changed. These are the changes for programmatic callers:

- **Blocked roles and memberships.** `planOrganization` can return a blocked
  change for a whole role or a whole team membership, with the key
  `organization.roles.<role>` or `organization.membership.<team>` and `to` set
  to `nobody`. Before, these keys always ended in the name of a holder or a
  member.
- **Fewer changes.** `planRepo` and `planOrganization` no longer return a change
  for some values declared at their default. The
  [changelog](../releases/changelog-0.x.md#052-2026-12-24) lists them.

## What changed in `0.5.1`

`0.5.1` is a corrective release, and an unchanged configuration can plan new
changes. [Moving from `0.5.0` to `0.5.1`](../releases/updating-0.x.md#moving-from-050-to-051)
says what to check first. These are the changes for programmatic callers:

- **Rulesets.** The lookup table that a ruleset change carries in
  `payload.context` is a plain object instead of a `Map`, so it survives being
  saved as JSON.
- **Selection.** `PlanSelector` accepts `repos`, a list of names, and
  `organization`.
- **Saved plans.** `PlanIdentity` accepts `octoformVersion`, and a plan can be
  rejected with `octoform-version-mismatch`.
- **Reads that fail.** `readPropertyValues` returns `undefined` when the values
  are refused. `readRepoFile` and `authenticatedLogin` raise on a failure that is
  not an answer. Access levels and classification results can be `UNREADABLE`,
  and `orgRulesets` can be `null`, which means unknown.
- **Results.** `ExistingEnvironment` carries `protection`. Plan and apply results
  can carry `skipped` and `unread`. `classify` and `propertiesSync` return the
  [exit codes](../commands/execution-contract.md#exit-codes) of the command line
  instead of `0` or `1`.

## What changed in `0.5.0`

Every existing configuration file keeps working and produces the plans it
produced on `0.4.x` — with the exception described under
[fixed behavior](#fixed-behavior).

Two exported shapes moved, which is what makes this a minor bump rather than a
patch:

- **`Change.repo` is optional.** A change to the account itself has no
  repository to name, and inventing one would make it group and count as
  though it did. Programmatic callers that read `change.repo` as a string have
  to handle its absence.
- **`planOrganization`, `setPropertyValues` and `putPropertySchema` take
  different arguments.** The first now receives the organization as it stands
  rather than only its settings; the other two take a list of repositories and
  a body built by the caller, because a definition has to be read before it is
  written.

The types of `Change` already had the operation kinds `attach`, `detach` and
`delete`, the risk level `destructive`, and `prerequisites`. `0.5.0` is the
first release that produces them, so a caller that never handled them is the
case to check.

### Fixed behavior

Several fixes change what a run does to a configuration you have not edited; the
[changelog](../releases/changelog.md) lists all of them. These three are worth
knowing before the first `0.5` apply:

- **Ruleset updates no longer delete the rules Octoform does not model, or the
  ones the policy does not mention.** Rules lost to an earlier release are not
  restored automatically; declare them, or re-add them in GitHub.
- **An undeclared ruleset key is no longer treated as a demand for GitHub's
  default**, so runs stop offering to strip approvals and protections nobody
  asked about.
- **`properties sync` no longer clears the fields it says nothing about.** On
  earlier releases it reset a property's description, default value and editor
  setting on every run. Check those three fields before assuming the
  definitions are as you left them.

The [0.3.1 behavior baseline](v0.3.1-baseline.md) remains the audited
implementation evidence for the `0.3` line, which stays published. Consult the
[changelog](../releases/changelog.md) for patch-level availability.

[typedoc]: https://github.com/hector-ae21/octoform/releases/download/v1.6.1/api.json
