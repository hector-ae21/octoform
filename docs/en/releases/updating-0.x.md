---
title: Notes for updating from 0.x
description: What to check for each version of Octoform 0.x that an update to 1.x skips.
---

Read the section of each version after yours, and then
[update to `1.0.0`](updating.md#updating-to-100) and newer.

## Updating to `0.9.1`

Nothing has to change. Make saved plans again.

## Updating to `0.9.0`

Run the new version once with `octoform config validate`. If it says that the configuration is valid,
nothing else is needed for the file.

| If you… | Then |
| --- | --- |
| Write a boolean as `yes`, `no`, `on`, `off` or between quotes | Write `true` or `false` |
| Write a number between quotes | Remove the quotes |
| Name a label, a milestone or another entry with a number, such as `name: 2024` | Put it between quotes |
| Write a color made of digits, such as `000000` | Put it between quotes |
| Give a property the value `true` or a number | Put it between quotes, because GitHub keeps text |
| Declare a number that GitHub does not accept, such as 12 required approvals | Correct it. The message gives the range |
| Call `getRepoDetail` with a policy | It leaves out the security settings with an endpoint of their own that the policy does not declare |
| Use saved plans | Make them again |
| Want to change one setting with a command | See [`octoform edit`](../commands/edit.md) |

These values were sent to GitHub before, which refused them or changed their meaning.

## Updating to `0.8.0`

Configuration files need no change, and nothing new is managed until you declare it.

| If you… | Then |
| --- | --- |
| Declare several accounts and use a `members` command that writes | Name one with `--owner` |
| Run `members remove` or `members convert` with `--yes` | Add `--allow-destructive` |
| Call `removeMember` or `convertMember` from a program | Pass `allowDestructive` beside `yes` |
| Use saved plans | Make them again |
| Want to run a workflow, remove a runner or limit interactions | See the [operations](../commands/ops.md) |

## Updating to `0.7.0`

From `0.6`, nothing in the configuration has to change. What is new is managed only when you
declare it.

| If you | Then |
| --- | --- |
| Saved a plan with an earlier version | Plan again |
| Declare a secret scanning setting that your GitHub plan does not include | The change is reported as blocked and the run exits `4`. It was reported as applied and came back on the next run |
| Change `deploy_from` of an environment from `protected_branches` to `any` with `apply --yes` | Add `--allow-destructive`. The change is destructive now |
| Make a repository public and give it a Pages site in one run | Nothing. The site is made after the repository is public |
| Want to manage secrets | Give the job the `OCTOFORM_SECRET_*` variables, and the token the [permission for secrets](../configuration/secrets.md#permissions) |
| Want to manage webhooks of an organization | A classic token also needs [`admin:org_hook`](../configuration/webhooks.md#permissions) |

## Updating to `0.6.0`

Configuration files keep working. Automation can need changes: check this list before you
update a workflow or a scheduled job.

| If you | Then |
| --- | --- |
| Run Node.js 20 | Move to Node.js 22 or newer first. Octoform stops with exit `2` on an older version |
| Use `apply --yes` and it can remove something | Add [`--allow-destructive`](../commands/apply.md#destructive-changes). Without it nothing is applied for that account, and the run exits `4` |
| Make a private repository public with `apply --yes` | Add `--allow-destructive`. The change is destructive now |
| Import a file that does not end in `.yml`, `.yaml` or `.json` | Rename it. It is not read otherwise |
| Seed a file through a link that leaves the folder of the configuration, or from `.git` | Copy the file beside the configuration |
| Name the repository of a required workflow without its owner | Write `owner/name`. The configuration does not load without it |
| Name a repository by a name it had before | Write its present name. The plan says which one it is |
| Run `classify --apply` or `properties sync` unattended | Add `--yes`. They ask first now, and exit `1` when nobody answers |
| Read `--format json` | Change the script as shown below |
| Write a repository name after `plan`, `apply` or `audit` | Use `--repo <name>`. The word was ignored, and the command ran on every repository |
| Pass an option that a command does not use | Remove it. It was ignored, and is now a usage error |
| Declare an environment without `reviewers` to remove them | Write `reviewers: []`. Without the key the stored reviewers stay |
| Name the same label, team member or other entry twice in one list | Remove the duplicate. The configuration does not load with it |
| Declare a single `owner` | Nothing now. A note recommends [`config migrate`](../commands/config.md#config-migrate) |
| Saved a plan with an earlier version | Plan again |

You can also replace the personal token of your automation with a
[GitHub App](../automation/github-app.md), which can now save and apply plans.

### Scripts that read the JSON output

| Version 1 | Version 2 |
| --- | --- |
| `data`, for one account | `owners[0].result` |
| `data[]`, for several accounts | `owners[].result` |
| `data.owner` or `data[].owner` | `owners[].owner` |
| `data[].error`, a text | `owners[].error.message`, beside `owners[].error.code` |
| No document when the run could not start | A document with `error` at the top |

Check `schemaVersion` before reading the rest. The
[execution contract](../commands/execution-contract.md#json-output) describes every field.

### Programs that call the library

- `OutputEnvelope` is now `CliOutput`.
- `apply`, `classify` and `propertiesSync` take `yes`, and `apply` also
  `allowDestructive`.
- Sixteen exports that served the internals of a plan are deprecated. They still work, and
  the editor shows the replacement of each one.
- Code that builds a repository's `structure` by hand has to give `seedFiles` for each file
  to seed and, when a team loses `admin`, `teamReach`. Without them those changes are
  blocked.

## Updating to `0.5.2`

**Who needs it.** Upgrade if a configuration declares an
[organization role](../configuration/roles.md#authoritative-and-its-two-guards)
with `authoritative: true` and lists only `teams`. `0.5.1` can revoke that role
from the account the run is authenticated as. For any other configuration it is
an ordinary corrective update. No configuration key changed.

**Whether an unchanged configuration can plan something different.** It can, in
these cases:

| In the configuration | What changes | What to do |
| --- | --- | --- |
| An authoritative team membership or role that names nobody | It is reported as blocked and the run exits `4`. `0.5.1` ignored it | Name who should stay, or remove `authoritative` |
| An authoritative role that lists only `teams`, and that the account of the run holds directly today | The whole role is blocked and the run exits `4`. `0.5.1` planned to revoke it from that account | Add the account to `users` |
| The same kind of role, planned with [a token without a user](../getting-started/authentication.md#tokens-of-a-github-app) | Revocations from teams are blocked, as those from users already were | Apply with the token of a user |
| A [ruleset](../configuration/ruleset-rules.md#rules), a [protected branch](../configuration/branch-protection.md#what-an-update-keeps) or a [property definition](../configuration/custom-properties.md) with a value written at its default | A change that came back on every run is gone | Nothing |

A scheduled job that treats exit `4` as a failure can start failing because of
the first three. The plan names the team or the role.

A plan saved by `0.5.1` is
[refused](../commands/apply.md#applying-a-saved-plan). Plan again with the new
version.

Coming from `0.5.0`, read
[what `0.5.1` changed](#moving-from-050-to-051) first.

## Moving from `0.5.0` to `0.5.1`

An unchanged configuration can plan new changes. Before the first apply:

1. **Expect organization changes.** `0.5.0` validated an
   [`organization` block](../configuration/organization.md) and never applied
   it. `0.5.1` plans it, so settings declared months ago can appear now.
2. **Expect inherited grants and values.** `access` and `properties` now
   [combine across layers](../configuration/document-composition.md#how-layers-combine),
   and an empty block no longer cancels what it inherits. If a repository was
   relying on that to drop a grant, cancel the entry with `null` or revoke it
   with `none`.
3. **Discard saved plans.** A file saved by `0.5.0` is refused.
4. **Check scripts that branch on exit codes or parse JSON.** An unreadable
   repository exits `4`, an unexpected error exits `5`, and a run over several
   owners prints one JSON document. See
   [exit codes](../commands/execution-contract.md#exit-codes) and
   [JSON output](../commands/execution-contract.md#json-output).
5. **Check the rulesets `0.5.0` updated.** Rule parameters Octoform does not
   model, and the application a required check was bound to, could be lost. They
   are not restored automatically.

Then run `octoform plan` and read every change. The
[changelog](changelog.md) lists every fix.

## Moving from `0.4` to `0.5`

Existing configuration files keep working. Read
[what changed in `0.5.0`](../reference/index.md#what-changed-in-050) as well as
the section above before the first apply: two exported shapes moved, and
several fixes change what a run does to a file you have not edited.

If you have ever run `properties sync`, check each definition's description,
default value and editor setting. Earlier releases reset all three on every
run.
