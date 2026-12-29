---
title: octoform plan
description: Produce a read-only deterministic comparison of desired and observed GitHub state, and optionally save it.
nav: Plan
---

`plan` loads configuration, discovers repositories, resolves effective policy,
observes requested state, and reports executable and blocked differences. It
never mutates GitHub.

```console
octoform plan --config octoform.yml
octoform plan --config octoform.yml --owner example-org
octoform plan --config octoform.yml --repo example-org/octoform
octoform plan --config octoform.yml --type npm-package
octoform plan --config octoform.yml --format json
octoform plan --config octoform.yml --out plan.json --expires-in 30
```

## Selection

`--owner` limits the run to the named accounts and is repeatable. `--repo`
selects one discovered repository, and accepts a qualified `owner/name` when
the same repository name exists under more than one selected account. `--type`
selects every repository with one resolved type. Supplying none of them
evaluates the complete managed set after exclusions. Use a narrow selector for
initial rollout and incident diagnosis.

A run narrowed by `--repo` or `--type`
[leaves organization changes out](index.md#narrowing-a-run) and says so.

Archived repositories are reported by name as skipped, and are neither read nor
counted as scanned. The exception is one whose policy declares
[`repo.archived: false`](../configuration/repository-settings.md#the-four-guarded-changes),
which is planned so that it can be unarchived.

## What a plan covers

A plan covers the selected repositories **and the account above them**. An
[`organization` block](../configuration/organization.md) produces changes in
the same plan, confirmed the same way, grouped under a heading that cannot be
mistaken for a repository name — a repository really can be called the same
thing as the organization that owns it:

```text
3 change(s) across 1 repositories:

  (example-org: the organization itself)
    organization.members.base_permission: write -> read
    organization.teams.platform-on-call: (unset) -> platform-on-call (Platform on-call); closed; under platform

  example-service
    access.teams.platform: (unset) -> maintain
```

The heading counts repositories only, so the organization's own group is not
included in that number.

Owner-level work is planned and applied before any repository, so a change to
the floor under every repository is never briefly wider than the file asks for.

> [!WARNING]
> **Fixed in 0.5.1**
>
> `0.5.0` accepted an `organization` block and planned nothing from it. The
> first `0.5.1` plan of an unchanged configuration can therefore show
> organization changes that were never applied.

## Operation identity

Every operation carries:

- a stable identifier, unchanged between two runs that plan the same change,
  so results can be correlated across runs and across output formats;
- the account it belongs to, and the repository when it belongs to one;
- an operation kind: `create`, `update`, `attach`, `detach` or `delete`;
- a risk level: `normal`, `sensitive`, `destructive` or `cost`;
- its prerequisites, and its before and after values.

Identifiers address a change in Octoform's own model. They are never a GitHub
object identity.

> [!NOTE]
> **Changed in 0.5.0**
>
> A change belonging to the account itself has **no** repository at all:
> `Change.repo` is optional, and inventing a value for it would make the
> change group and count as though it belonged to a repository. Programmatic
> callers that read `change.repo` as a string have to handle its absence.

### Risk levels

| Level | What it means | Examples |
| --- | --- | --- |
| `normal` | Metadata | A description, a label color, a team's notification setting |
| `sensitive` | It affects access, merge safety, or reaches beyond what the file names | `base_permission`, an organization ruleset, an organization role, any `access` grant, branch protection, making a repository private, turning off a security setting, a repository property value |
| `destructive` | Another run cannot undo it | A deleted team, a deleted property definition, a revoked grant, a deleted label, making a repository public |
| `cost` | It can use paid licenses | Turning on `code_security` or `advanced_security` where they are paid, in a repository or in a security configuration, or making a repository private while one is on |

Risk is carried on every change in `--format json` and in a saved plan. `apply` counts the
changes by risk, marks the sensitive and destructive ones, and asks for a separate
[authorization](apply.md#destructive-changes) for the destructive ones.

## Determinism and concurrency

Two runs against unchanged state produce the same operations in the same
order, regardless of the order the API happened to answer in. Ordering is part
of the contract, not an accident of pagination.

`--concurrency <n>` bounds how many repositories are worked on at once within
one account; it defaults to `4`. Accounts themselves run one at a time, in the
order the configuration declares them, so their reports never interleave.

A failure inside one account does not stop another: by default the run
continues and reports every account's outcome. `--fail-fast`
[stops after the first account that fails](index.md#stopping-at-the-first-failure)
instead. A repository that cannot be read is named and counted as failed in the
summary, and is never treated as "no changes".

## Plan categories

| Result | Meaning |
| --- | --- |
| Executable change | Current state is readable, differs from policy, and the operation is available. |
| Warning | The change can execute but has a consequence requiring attention, such as workflow references during branch rename. |
| Blocked change | Desired and current state cannot be reconciled safely, or the capability is unavailable. It will never reach the applier. |
| No change | The field matches or is not managed. |

Blocked changes remain visible with their reason. Unreadable state is not
converted into a guessed current value.

> [!NOTE]
> **Available since 0.4.1**
>
> A reason explains itself from what was observed. Where repository
> visibility settles the question — GitHub hides scanning settings outside a
> public repository without Advanced Security — the report names that;
> where it does not, it says only that the value could not be read, rather
> than guessing at a commercial plan.

## Reading the summary

The per-account counts put each repository in exactly one bucket, so they sum
to the number scanned. Archived repositories that were skipped are counted
separately. A repository that has both an executable change and a
blocked one is therefore counted as changed.

> [!NOTE]
> **Available since 0.4.1**
>
> Because that would understate how much of a run cannot be applied, the
> number of repositories carrying blocked work is stated alongside the
> totals whenever it is larger:
>
> ```text
> Total — scanned: 49, changed: 18, blocked: 9, failed: 0, unchanged: 22
> 16 repositories carry blocked work; 7 of them are counted above as
> changed because they also have changes to apply.
> ```
>
> `PlanSummary` exposes the same number as `blockedRepositories`.

## Saving a plan

`--out <path>` writes the reviewed plan to a versioned JSON file, with
owner-only permissions where the platform supports them. The file records the
schema version, the version of Octoform that produced it, the authenticated
actor, each target account's numeric identity, a digest of the resolved
configuration and of every source file that contributed to it, the observation
time, an expiry, and the operations themselves.

`--expires-in <minutes>` sets that expiry; it defaults to `60`.
[`apply --plan`](apply.md#applying-a-saved-plan) re-checks every one of those
claims, and reads GitHub again, before it touches anything.

Nothing is saved when an account cannot be planned: a file that silently left
one out would look like a complete review. The run names the account instead. A
repository that could not be read does not prevent saving; the run names it and
says that the file has no changes for it.

The file records absolute paths, so apply it on a machine where the
configuration is at the same path. It also records who planned it, so saving a
plan needs a token whose account Octoform can tell, and the same account has to apply it.
A [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app) is one account
for all its tokens.

> [!WARNING]
> **Fixed in 0.5.1**
>
> `0.5.0` could save a file that was missing an account it failed to plan, and
> a file that `apply --plan` could not apply in full.

The file is written whole or not at all, and only its owner can read it, even when it
replaces one that allowed more. Octoform refuses a path whose folder is missing, or that
holds anything but a regular file, such as a symbolic link. The code of that refusal is
`plan.unwritable`.

The plan file is exactly as sensitive as the configuration it came from: it
names private repositories and their settings. It carries no credential.

## Exit and output

| Situation | Exit |
| --- | --- |
| Nothing to do | `0` |
| Executable changes found | `1` |
| One or more changes blocked, or a repository could not be read | `4` |
| Configuration or selector error | `2` |
| Authentication or permission failure | `3` |
| GitHub API or unexpected failure | `5` |

Blocked or unread outranks executable changes, so a plan with both exits `4`.

Text output is human-oriented; do not depend on its layout as a stable machine
API. Use `--format json` for a versioned envelope instead, described in the
[execution contract](execution-contract.md#json-output).
