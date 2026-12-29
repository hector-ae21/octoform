---
title: octoform apply
description: Confirm and execute an Octoform plan, or apply exactly a previously reviewed one.
nav: Apply
---

`apply` has two modes. By default it calls the same planning implementation as
`plan`, displays the resulting executable changes, requests confirmation, and
applies only that change set. Given `--plan`, it applies exactly a plan that
was saved earlier, after checking that it is still valid.

```console
octoform apply --config octoform.yml --repo example-org/octoform
octoform apply --plan plan.json
```

`--repo` and `--type` narrow the run as they do for [`plan`](plan.md), and neither goes with `--plan`.

## Confirmation

Interactive execution asks before mutation and defaults to refusal. Declining
returns exit code `1` and writes nothing, and so does a prompt whose input ends
without an answer. `--yes` or `-y` skips the prompt and is intended for an
externally protected automation boundary, not initial use.

Blocked changes are counted and reported but excluded from mutation. A change
shown only as blocked cannot be made executable by confirmation.

## Destructive changes

A destructive change cannot be undone by another run. It removes something that GitHub does
not keep, such as a team, a label or a variable, or it makes a private repository public. Before the question, `apply` counts the changes by risk and lists the
destructive ones together. Then it asks for more than a `y`:

| Run | What authorizes them |
| --- | --- |
| Interactive | Typing the login of the account |
| Interactive with `--allow-destructive` | The usual `y` |
| Unattended with `--yes` | Only `--allow-destructive` beside it |

With `--yes` alone, an account whose plan has a destructive change gets **no change at all**,
and the run exits `4`. A saved plan that holds one applies nothing, for any account.

```console
octoform apply --plan plan.json --yes --allow-destructive
```

A change with a cost is treated in the same way. Nothing Octoform manages today has one.

> [!WARNING]
> **Changed in 0.6.0**
>
> `--yes` used to authorize everything. Add `--allow-destructive` only to the jobs that
> are meant to remove something or to publish a repository.

## Applying a saved plan

```console
octoform plan  --config octoform.yml --out plan.json
octoform apply --plan plan.json
```

This is the mode to prefer in automation, because the job that mutates applies
exactly what the reviewing job produced. Before anything is touched, every
claim the file makes is re-checked, and the run refuses with a distinct named
reason when:

| Reason | Meaning |
| --- | --- |
| `unsupported-schema-version` | The file uses a format this version of Octoform cannot read. |
| `octoform-version-mismatch` | Another version of Octoform saved the plan. |
| `expired` | The plan is older than the expiry it recorded. |
| `actor-mismatch` | The current token authenticates as a different account than the one that produced the plan. |
| `owner-identity-mismatch` | A target account now resolves to a different numeric identity — a rename, or a different account reusing the login. |
| `source-digest-mismatch` | A configuration file that contributed to the plan has changed, or can no longer be read. |
| `config-digest-mismatch` | The configuration still loads, but no longer resolves to what the plan was made against. |

### GitHub is read again before writing

The digests above prove that the configuration did not change. They say nothing
about GitHub, so once the plan is confirmed, Octoform reads the repositories and
the organization the file touches and plans them again. If any saved change is no
longer exactly what would be planned now, nothing is applied for any account,
and each difference is listed:

```text
Refusing to apply plan.json: GitHub no longer matches what the plan recorded.
  example-org/example-service  features.wiki: is no longer part of a plan: GitHub already matches it, or what it applies to is gone
Nothing was changed. Run 'octoform plan' again and review the new plan.
```

The file is refused in the same way when a change in it waits for another one that would be
applied and is not in the file.

A stale plan fails. It is never silently repaired or replaced by a new one.
Verification answers `2`, a usage error, because the input was wrong rather than
the operation. A refused token answers `3` and a GitHub API failure `5`, as in
any other command.

<a id="what-applies-with-plan"></a>
### What applies with `--plan`

The file decides the scope, so the whole file is applied, organization changes
included. To apply less, save a narrower plan. The configuration is read from the
path the file recorded, which is shown before the question. `--config`, `--yes`,
`--allow-destructive`, `--concurrency` and `--format` can accompany `--plan`; any other option
is refused with exit code `2`.

### Pin the configuration

The plan file says which configuration it was made with. Give the path you expect, and a plan
made with any other file is refused with exit code `2` before GitHub is contacted:

```console
octoform apply --plan plan.json --config octoform.yml
```

Do this in every job that receives the plan from another one.

> [!WARNING]
> **Fixed in 0.5.1**
>
> `0.5.0` left organization changes and property values out of a saved plan
> without saying so, failed every repository ruleset in it, did not read
> GitHub again, and ignored the selectors that are now refused. A plan it
> saved has to be made again with the version you run.

The saved plan is trusted exactly as far as the configuration file is: both
are ordinary files on disk. Its digests detect a plan that no longer matches
the world it was made in, not an attacker who can rewrite files at will.

## One setting only

[`octoform edit`](edit.md) changes one setting in the file and applies it, and leaves everything else
that is pending.

## Accounts and concurrency

`--owner` limits the run to the named accounts and is repeatable.
`--concurrency <n>` bounds how many repositories are worked on at once within
one account, defaulting to `4`. A failure in one account does not stop
another; `--fail-fast`
[stops after the first one that fails](index.md#stopping-at-the-first-failure)
instead. Every run ends with a stable summary of applied, failed, and blocked
counts, per account and across the whole selection. Every change that was
planned ends as exactly one of the three.

## Operation order

The account is brought into agreement with the file before any repository is
touched:

1. Organization settings, in one request.
2. Custom property definitions, one at a time, each read before it is written.
3. The organization's Actions settings, runner groups and variables.
4. Teams, team membership, and organization role assignments, ordered by their
   dependencies rather than by the order the file happens to be written in.
5. Organization rulesets, last of the owner-level work, because they reach
   furthest.

Repository property values that several repositories share come next, in
requests of up to thirty repositories.

Then, per repository:

1. Unarchive, when planned. Everything else waits for it.
2. Repository settings, private visibility and the repository rename, bundled into one
   request, followed by the settings that need GraphQL.
3. Topics and security settings.
4. Default branch rename, then the branches that have to exist.
5. User access and team access.
6. Labels, milestones and the remaining property values.
7. Environments, branch protection and rulesets.
8. Files.
9. Public visibility, when planned, and only if every planned access, environment, branch
   protection and ruleset change succeeded. The settings that GitHub takes only on a public
   repository come right after it.
10. Archive, when planned, and only if everything else succeeded.

The default branch is renamed before operations that can name a branch, and
everything after a repository rename uses the new name. If a bundled request
fails, every field in that request receives the same failure because individual
success cannot be established.

## Order comes from a dependency graph

> [!NOTE]
> **Available since 0.5.0**
>
> Apply order is derived from what each change waits for, not from the order
> the steps are written in. A change records its prerequisites, and the graph
> does two things with them: it attempts a prerequisite first, and it
> **blocks** — rather than attempts — anything whose prerequisite failed.
>
> A child team is not sent to sit under a parent whose creation failed. A
> member is not added to a team that does not exist. A repository setting is
> not written to a repository that is still archived.
>
> See [owner reconciliation](../architecture/behavior/owner-reconciliation.md)
> for the graph itself.

## Partial failure

A failure in one endpoint group does not suppress unrelated groups, unless
something depended on it — in which case the dependent is reported as blocked
with the reason, rather than attempted and failing for a second time.

The command leaves successful earlier groups in place. There is no transaction
or automatic rollback across GitHub endpoints.

## Exit codes

| Situation | Exit |
| --- | --- |
| Everything requested was applied, or there was nothing to apply | `0` |
| Declined at the prompt | `1` |
| Configuration or selector error, or a saved plan that was refused | `2` |
| Authentication or permission failure | `3` |
| Nothing failed, but something was blocked, a repository could not be read, or a destructive change was not authorized | `4` |
| Any attempted change failed, or the run itself failed | `5` |

A repository that could not be read is named and counted, and it is never taken
for one that needed nothing.

## Recovery

1. Preserve the output and identify successful and failed groups.
2. Run `plan` again to observe actual post-failure state.
3. Correct permissions, availability, configuration, or repository state.
4. Apply a narrowed plan only after reviewing the new diff.

To revert a successful value, declare its previous value and apply another
reviewed plan. Removing a field stops management but does not reverse an
already applied value.

There is no rollback command, and some changes a second run cannot undo. See
[incidents and recovery](../security/incidents-and-recovery.md) for which ones
and why.

See the [plan and apply guide](../guides/plan-and-apply.md) for a complete
operator procedure.
