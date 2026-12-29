---
title: Command-line reference
description: Choose and operate every command exposed by Octoform 1.x.
nav: Command overview
---

Octoform separates observation, planning, confirmation, and mutation into
explicit commands. Start with a read-only command and narrow the account and
repository set before introducing writes.

```text
octoform init       --owner <login> [--repo <name>]... [--out <path>] [--include <labels|milestones>]...
octoform audit      [--config <path>] [--owner <login>]... [--repo <name>] [--strict] [--fail-fast]
octoform plan       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--strict]
                    [--concurrency <n>] [--fail-fast] [--out <path>] [--expires-in <minutes>]
octoform apply      [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--yes]
                    [--allow-destructive] [--strict] [--concurrency <n>] [--fail-fast]
octoform apply      --plan <path> [--config <path>] [--yes] [--allow-destructive] [--concurrency <n>]
octoform edit set   <key> [<value>] [--from <file>] [--repo <name>]
octoform edit unset <key> [--repo <name>]
octoform edit team     <create|update|delete|add|remove> --team <slug>
octoform edit role     <grant|revoke> --role <role> (--user <login> | --team <slug>)
octoform edit access   <grant|revoke> --repo <name> (--user <login> | --team <slug>)
octoform edit property <set|unset|define|delete> --property <name>
octoform edit ruleset  <create|update> --ruleset <name> --from <file> [--repo <name>]
octoform classify   [--config <path>] [--owner <login>]... [--apply] [--yes] [--strict] [--fail-fast]
octoform properties sync [--config <path>] [--owner <login>]... [--yes] [--strict] [--fail-fast]
octoform config validate [--config <path>]
octoform config migrate  [--config <path>] [--write]
octoform inspect config       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>]
octoform inspect capabilities [--config <path>] [--owner <login>]... [--repo <name>] [--strict] [--fail-fast]
octoform inspect members      [--config <path>] [--owner <login>]... [--strict] [--fail-fast]
octoform inspect apps         [--config <path>] [--owner <login>]... [--strict] [--fail-fast]
octoform members invite  --user <login> [--role <role>] [--config <path>] [--owner <login>] [--yes] [--strict]
octoform members remove  --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive]
                         [--strict]
octoform members convert --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive]
                         [--strict]
octoform ops members   <invite|remove|convert|withdraw> --user <login>
octoform ops workflow  <dispatch|enable|disable> --repo <name> --workflow <file|id> [--ref <ref>]
                       [--input <name=value>]...
octoform ops run       <cancel|rerun> --repo <name> --run <id> [--failed]
octoform ops runners   <list|remove> [--repo <name>] [--runner <name>]
octoform ops webhooks  <deliveries|redeliver> --url <address> [--repo <name>] [--delivery <id>]
octoform ops interactions <show|limit|clear> [--repo <name>] [--to <group>] [--for <duration>]
```

Every command also takes `--format <text|json>`. The operations of `ops` also take `--config`,
`--owner`, `--strict` and, when they write, `--yes`. The `edit` commands also take `--config`,
`--owner`, `--yes`, `--allow-destructive` and `--no-yaml-sync`; [their page](edit.md) lists the rest.

`octoform --version` prints the installed version.

## Choose a command

| Command | Primary purpose | Writes to GitHub |
| --- | --- | --- |
| [`init`](init.md) | Write a configuration from what an account already has | Never |
| [`audit`](audit.md) | Inventory repositories and report compliance findings | Never |
| [`plan`](plan.md) | Compare resolved policy with observed state, and optionally save the result | Never |
| [`apply`](apply.md) | Show, confirm, and execute a plan | Yes, after asking |
| [`edit`](edit.md) | Change one setting in the configuration file and on GitHub | Yes, after asking |
| [`classify`](classify.md) | Propose missing repository types | Only with `--apply`, after asking |
| [`properties sync`](properties-sync.md) | Synchronize the organization type property and declared values | Yes, after asking |
| [`config validate`](config.md) | Load and report a configuration offline | Never |
| [`config migrate`](config.md) | Convert a single-owner file to the multi-owner shape | Never |
| [`inspect config`](inspect.md) | Print the fully resolved configuration, or where each value of a repository comes from | Never |
| [`inspect capabilities`](inspect.md) | Print what each selected account supports, and why | Never |
| [`inspect members`](members.md) | Print who is in the organization, and which named people are not | Never |
| [`inspect apps`](inspect.md#inspect-apps) | Print which GitHub Apps are installed in the organization | Never |
| [`members invite`](members.md) | Invite one person, who is emailed about it | Yes, after asking |
| [`members remove`](members.md) | Remove one person, or withdraw their unanswered invitation | Yes, after asking |
| [`members convert`](members.md) | Turn one member into an outside collaborator | Yes, after asking |
| [`ops`](ops.md) | Act once on a workflow, a run, a runner, a webhook delivery, an interaction limit or a member | Yes, after asking. Its listings never |

`config validate`, `config migrate`, and `inspect config` never contact GitHub
at all. They need no token.

The `members` and `ops` commands write outside a plan, and `apply` never does what they do.
Organization membership is deliberately not declarative; see
[why these are commands and not policy](members.md#why-these-are-commands-and-not-policy).

## Common options

Write the value of an option after a space or, since `1.0.1`, after `=`:
`--format json` or `--format=json`.

| Option | Commands | Meaning |
| --- | --- | --- |
| `--config <path>` | All | Root configuration; defaults to `octoform.yml` in the working directory. |
| `--owner <login>` | All GitHub-facing commands, `inspect config` | Limit the run to the named account. Repeatable. A login the configuration does not declare is an error, never a silent no-op. |
| `--repo <name>` | `audit`, `plan`, `apply`, `inspect capabilities`, `edit`, `ops` | Limit to one repository. Accepts a qualified `owner/name`. |
| `--type <type>` | `plan`, `apply` | Limit policy evaluation to repositories with one resolved type. |
| `--user <login>` | `members`, `ops members` | The one person the command is about. Required. |
| `--role <role>` | `members invite` | `admin`, `direct_member` or `billing_manager`. Defaults to `direct_member`. |
| `--concurrency <n>` | `plan`, `apply` | Repositories worked on at once within an account. Defaults to `4`. |
| `--fail-fast` | GitHub-facing commands that can reach several accounts | [Stop at the first account that fails](#stopping-at-the-first-failure), instead of continuing through the rest. |
| `--format <text\|json>` | All | Output format. `json` writes [one document](execution-contract.md#json-output). Defaults to `text`. |
| `--out <path>` | `plan` | Save the reviewed plan for a later `apply --plan`. |
| `--expires-in <minutes>` | `plan --out` | How long the saved plan stays valid. Defaults to `60`. |
| `--plan <path>` | `apply` | Apply exactly a previously saved plan. `--config` [pins its configuration](apply.md#pin-the-configuration). Only `--yes`, `--allow-destructive`, `--concurrency` and `--format` can also accompany it. |
| `--strict` | All GitHub-facing commands | Fail the run when [`classify.property` is declared for a personal account](inspect.md#declarations-that-do-not-apply). |
| `--no-yaml-sync` | `edit` | Apply without writing the configuration file. The next `apply` can undo it. |
| `--write` | `config migrate` | Update the file in place instead of previewing. |
| `--yes`, `-y` | `apply`, `classify --apply`, `edit`, `properties sync`, `members`, `ops` | Write without asking. It does not authorize destructive changes. |
| `--allow-destructive` | `apply`, `edit`, `members remove`, `members convert`, `ops runners remove` | [Authorize destructive changes](apply.md#destructive-changes). |
| `--apply` | `classify` | Persist proposals instead of printing them only. |
| `--help`, `-h` | All | Print usage and exit successfully. |
| `--version`, `-v` | None | Print the version and exit. |

## Selecting accounts

A configuration can describe several accounts. Without `--owner`, every
declared account is included, in declaration order. With it, only the named
ones are, and a run that touches more than one account — or that was narrowed
by a selector — prints a scope summary of which accounts are selected and
which were excluded before it does anything else.

`--repo` accepts a bare name or a qualified `owner/name`. A bare name that
matches repositories under more than one selected account is rejected, and the
error lists the qualified forms that would resolve it. A qualified selector
that contradicts an explicit `--owner` is rejected rather than silently
preferring one of the two.

Account logins and repository names match in any case, as they do on GitHub.
Types are exact.

## Narrowing a run

`--repo` has to name a repository that a selected account has, and `--type` a
type the configuration declares or uses. Anything else is a usage error. When
the repository exists but is excluded or archived, the run says so instead.

A run narrowed by `--repo` or `--type` covers repositories only. Changes to the
organization itself are left out, and the run says it:

```text
Note: organization changes are left out of a run narrowed by --repo or --type.
```

To see them, run `plan` without either option. Without them, an organization is
planned even when no repository matches.

> [!NOTE]
> **Changed in 0.5.1**
>
> `0.5.0` accepted a `--repo` or a `--type` that matched nothing and reported
> an empty result, and `audit` ignored `--repo`.

## Stopping at the first failure

By default, an account that fails is reported and the rest of the selection
continues. With `--fail-fast` the run stops after the first account that ends
with status `5` (something failed) or `3` (the token was refused), and names the
accounts it did not run. An account that only has blocked changes, status `4`,
does not stop it.

> [!NOTE]
> **Changed in 0.5.1**
>
> `0.5.0` stopped only after an account that could not be reached at all, not
> after one whose changes failed.

## Usage errors

Unknown options, missing option values, and invalid command or subcommand forms are usage
errors, and so is an option that the command does not use. See the
[execution contract](execution-contract.md) for authentication, exit codes,
failure categories, JSON output, and programmatic alternatives.
