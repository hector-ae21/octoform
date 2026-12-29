---
title: Update Octoform
description: Update Octoform with matched documentation, configuration validation, narrow planning, and recovery evidence.
---

Treat an Octoform update as a governance-tool change: review behavior first,
validate configuration against the exact package, and observe a narrow scope
before permitting mutation.

## Before updating

1. Record the installed version with your package manager.
2. Read the [documentation changelog](changelog.md) and application Release
   notes between the installed and target patches.
3. Check [what each version brings](index.md#what-each-version-brings).
4. Review configuration, CLI, permissions, limitations, and automation changes.
5. Preserve the current lockfile and configuration revision as the recovery
   point.

## Validate the target

Install an exact version in a reviewed branch or isolated workspace:

```console
npm install --save-exact @hector21/octoform@1.6.1
```

This is the version that this documentation was checked with.

Run project tests and load every root configuration used in production. If a
shared preset serves several owners, validate every consuming root rather than
only the preset file.

## Observe before mutation

1. Run `audit` to confirm owner and repository discovery.
2. Run `plan --repo <name>` for a representative repository.
3. Inspect executable, warning, and blocked entries.
4. Expand to `--type <type>` before reviewing the complete owner.
5. Run `plan` without `--repo` or `--type` and review the complete owner. A
   narrowed run leaves [organization changes](../configuration/organization.md)
   out, so this is the only step that shows them.
6. Discard any plan file saved by the previous version. `apply --plan` refuses
   a plan that another Octoform version saved.
7. Update protected automation only after interactive or isolated validation.

Do not compare only console formatting. Confirm selected repositories, resolved
policy, capability decisions, endpoint effects, and recovery behavior.

## Apply and recover

Use normal confirmation for the first apply. After partial failure, run a fresh
plan because successful endpoint groups are not automatically rolled back.

If the target version is unsuitable, restore the previous package and lockfile,
then plan again. Downgrading the executable does not revert GitHub values already
applied; restore those by declaring their previous values and reviewing another
plan.

## Updating to `1.6.1`

From `1.6.0`, install it. Configurations, commands and output need no change.

## Updating to `1.6.0`

From `1.5.x`, install it. Configurations and output need no change. Without arguments, `octoform` now prints its help
and exits with status `0`; before, it exited `2`, so a script that relied on that failure must check its arguments
itself.

## Updating to `1.5.2`

From `1.5.1`, install it. Configurations and output need no change. `config migrate --write` now refuses, with exit
status `2`, when `git` is missing, as in the container image, or fails.

## Updating to `1.5.1`

From `1.5.0`, install it. Configurations, commands and output need no change. On Linux, the executable of `1.5.0`
needed `libatomic`; this one does not.

## Updating to `1.5.0`

From `1.4.x`, install it. Configurations, commands and output need no change.

## Updating to `1.4.0`

From `1.3.x`, install it. Configurations, commands and output need no change. A fine-grained token that plans
`security.ai_scan` also needs Code scanning alerts (read).

## Updating to `1.3.2`

From `1.3.1`, install it. Configurations, commands and output need no change. If your program calls the library,
give `concurrency` a positive integer or leave it out.

## Updating to `1.3.1`

From `1.3.0`, install it and run `config validate`. A configuration that holds `.`
or `..` as a [name or a path segment](../configuration/index.md#names-and-paths)
is refused now. Rename the entry, or write the path without it.

## Updating to `1.0.1`

From `1.0.0`, install it and run `plan`. Two things can look different:

- An empty field inside a list, such as `required_approvals:` in a ruleset, now means "not managed". If a
  run of `1.0.0` already lowered or removed something because of one, declare the value you want.
- A team name, a `due` date, a description or a property type that GitHub would refuse, or change, is now
  blocked before anything is sent. The message says what to write.

Make saved plans again.

## Updating to `1.0.0`

From `0.9`, the configuration, the commands and the output need no change. From an earlier version, read
[the notes of each version you skip](updating-0.x.md) first, in order.

| If you… | Then |
| --- | --- |
| Only use the command line | Nothing. Check the next two rows |
| Use saved plans | Make them again |
| Run `edit` on a configuration file that is read-only | Make it writable. It is refused now, with `config.not-written` |
| Decide what to do by the exit status when a token expires | A token refused after something was sent ends the run with `5`. Refused before that, it still ends with `3` |
| Import Octoform from a program | Check the table below |
| Stay on `0.9` | It gets [no more fixes](compatibility.md#older-versions). Update |

These exports were deprecated in `0.6.0` and are gone, with the types that only they used:

| Removed | Use instead |
| --- | --- |
| `APPLICABILITY` | `notApplicable`, which answers for one account |
| `PRECEDENCE`, `collectionSemantics`, `configModel` | [`config-model.json`](https://github.com/hector-ae21/octoform/releases/download/v1.6.1/config-model.json), attached to each release |
| `findCredentialShapedValue` | `loadConfig`, which refuses a configuration that holds a credential |
| `parseRepoSelector`, `narrowToQualifiedRepo` | `selectOwners` and `PlanSelector` |
| `detectLimits` | `inspectCapabilities` |
| `readOrganizationRulesets`, `readPropertyDefinitions`, `readOrganizationRoles`, `resolveOwnerNames`, `readTeamMembers` | `plan`, which reads what its policy declares |
| `setPropertyValues` | `applyPropertyValues` with the changes of a plan |
| `putPropertySchema`, `deletePropertySchema` | `applyOrganizationChanges` with the changes of a plan |

## Updating between versions of `0.x`

Update to the newest `1.x` directly. Read [the notes of each `0.x` version](updating-0.x.md) that you skip.
