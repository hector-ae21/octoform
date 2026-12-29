---
title: Troubleshooting
description: Diagnose configuration, authentication, capability, planning, and apply failures in Octoform 1.0.
---

Begin with the exit code, then preserve the complete diagnostic and the
affected change. Redact tokens and private repository names before sharing it.

## Fast diagnosis

| Symptom | Likely cause | Next action |
| --- | --- | --- |
| Exit `2` with usage | Unknown command/option or missing option value | Correct the command line |
| Exit `2` with a message about the configuration | Invalid configuration, unreadable import, or invalid YAML | Run [`config validate`](../commands/config.md#config-validate); it names the file and the path |
| Exit `2` naming `--repo` or `--type` | No selected account has that repository, or the configuration never mentions that type | Correct the selector |
| Exit `3` before repository output | The token is missing, was refused, or lacks a scope | Check the token and its access |
| Exit `4`, and nothing applied by `apply --yes` | The plan has a destructive change | Review it, then add [`--allow-destructive`](../commands/apply.md#destructive-changes) |
| A scheduled `classify --apply` or `properties sync` exits `1` | It asks first, and nobody answered | Add `--yes` |
| `members remove` refuses an owner with a GitHub App token | An App does not remove or convert owners | Use the token of a person |
| New organization changes after upgrading to `0.5.1` | `0.5.0` ignored the `organization` block | Review them: they are what the file has been asking for |
| New grants or property values after upgrading to `0.5.1` | `0.5.0` dropped inherited entries when a narrower layer declared its own | Review them; cancel one with `null` if it was never wanted |
| Organization changes missing from a plan | The run was narrowed by `--repo` or `--type` | Plan without either option |
| A configuration that loaded in `0.5.0` declares a name twice | Two keys of one map differ only in case | Keep one of them |
| A saved plan is refused | The configuration, the version, the account or GitHub changed since it was saved | Read the reason, then [plan again](../commands/apply.md#applying-a-saved-plan) |
| `plan --out` saves nothing | An account could not be planned, or GitHub does not say which account the token acts as | Fix the reported account or token, and save again |
| Missing classic scope message | Classic PAT lacks `repo` or `admin:org` | Refresh only the named scope |
| Blocked current value | GitHub did not expose enough state | Check feature availability and read permission |
| Ruleset blocked on a private repository | Repository/token capability probe was inconclusive or forbidden | Confirm administration access and repository plan capability |
| File creation fails | File appeared after planning or source path is wrong | Re-plan; verify `files[].from` relative to its declaring YAML |
| Branch rename warning | Workflow names the old branch explicitly | Update the workflow trigger before applying rename |
| Apply exits `5` after some successes | Independent endpoint group failed | Run a fresh plan and reconcile the remaining state |
| Apply exits `4` and names a repository | The repository could not be read, so nothing was planned for it | Check the token's access to it and run again |
| A repository is missing from the plan | It is archived or excluded | Look for it in the skipped line; declare `repo.archived: false` to unarchive it |
| An authoritative team or role is blocked and its new value is `nobody` | Its lists name nobody | Name who should stay, or remove `authoritative`; see [the two guards](../configuration/teams.md#authoritative-and-its-two-guards) |
| An authoritative role is blocked because it would be revoked from the account the run uses | Its lists leave that account out | Add the account to `users`; see [the guards for roles](../configuration/roles.md#authoritative-and-its-two-guards) |
| A plan exits `4` after upgrading to `0.5.2` | `0.5.1` ignored an authoritative list that names nobody, and did not guard a role that lists only teams | Fix the blocked team or role as above |
| A ruleset, a protected branch or a property definition is planned again on every run | `0.5.1` took some values written at their default for a difference | [Update to `0.5.2`](../releases/updating-0.x.md#updating-to-052) |
| A branch's protection and its ruleset both blocked | One policy governs the branch through both mechanisms | Delete one of them; see [classic branch protection](../configuration/branch-protection.md#one-branch-one-mechanism) |
| A team you have appears as a creation | The slug in the file is not the slug GitHub uses | Add the current slug to [`rename_from`](../configuration/teams.md#rename_from), not a second team |
| Every property definition blocked at once | The definitions could not be read, and the write endpoint replaces | Grant organization custom-property read; the block is per-account, not per-property |
| A role name refused | GitHub has no endpoint that creates an organization role | Create the role in GitHub, then assign it |
| A child team blocked after its parent failed | The prerequisite failed, so the dependent was never attempted | Fix the parent's failure and run again |
| An `access` grant keeps re-planning | The invitation has not been answered | It should not; if it does, check that the invitation is visible to the token |

## Configuration cannot be loaded

Check, in order:

1. `--config` points to a readable YAML mapping.
2. The resolved import chain declares `owner`, or `version: 1` and `owners`,
   but not both.
3. Import paths are relative to the file that declares them.
4. Imports contain no cycle.
5. Every `repos.<name>.type` exists under `types` when types are declared.
6. Every `files[].from` exists relative to its declaring file, and inside its
   directory.
7. No two keys of `owners`, `repos`, `access.users`, `access.teams` or
   `organization.teams` differ only in case.

## A change is blocked

A block is an expected safety result, not an internal exception. Octoform
distinguishes unsupported, forbidden, and unreadable state when the GitHub
response provides enough evidence. Do not convert an unreadable value into an
assumed `false`.

## Fine-grained token appears to have no scopes

Fine-grained tokens do not expose the classic `x-oauth-scopes` header.
Octoform therefore lets the endpoint decide. A subsequent `403` should be
resolved by granting the smallest repository permission required for that
specific capability, not by replacing the token with an unrestricted classic
PAT.

## Apply was declined

Declining confirmation exits `1` and performs no mutation, and so does a prompt
whose input ends without an answer, as in a job that has no terminal. Exit `1`
never means that something failed: a failure exits `5`.

## Something was refused rather than blocked

Several refusals are Octoform's decisions rather than GitHub's, and they exit
`4` with the reason. GitHub would perform every one of them:

- Removing or converting the **only remaining owner** of an organization.
- Removing or converting **the account the run is authenticated as**.
- Removing or lowering that account's own `admin` access to a repository.
- An `authoritative` team membership or role that names nobody.
- An `authoritative` team membership, or an `authoritative` role with `users`,
  that does not name the authenticated account.
- An `authoritative` role with only `teams`, when the authenticated account is
  among the users who hold it today.
- Removing a person or a team from an authoritative list, or anybody's `admin`
  access, or any owner, when the token does not say which account it belongs
  to.
- Deleting a team whose children the configuration declares should exist.

Each is about leaving nobody able to undo the change. If you genuinely intend
one of them, do it in GitHub with a different account, not by working around
the guard.

## A change reached repositories the file does not name

That is what an organization-level setting does, and the plan reported it as
`sensitive` for that reason. Three settings have that reach: the base
permission, an organization ruleset, and an organization role.

For a ruleset, set `enforcement: evaluate` and run again: it stops blocking
immediately and reports what it would have blocked. See
[recovering from an owner-level change](../security/incidents-and-recovery.md#recovering-from-an-owner-level-change).

## Report a reproducible problem

Include the exact Octoform and Node versions, command, exit code, sanitized
configuration fragment, public/fictitious reproduction, and complete redacted
diagnostic. Use private vulnerability reporting for any suspected security
issue or credential exposure.
