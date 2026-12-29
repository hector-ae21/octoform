---
title: Authentication and exit codes
description: Understand Octoform credentials, failure categories, frozen exit codes, JSON output, and programmatic use.
---

Command output should be treated as potentially sensitive repository
information even though no token is ever printed.

## Where a token comes from

Octoform searches exactly three places, in this order, and nothing else:

1. a token passed by a programmatic caller, either directly or through a token
   provider function;
2. `GITHUB_TOKEN`;
3. `GH_TOKEN`.

Configuration has no credential field, and a secret is never accepted as a
command-line flag: process arguments are readable by other processes on the
same machine.

A configuration value shaped like an issued GitHub token — `ghp_`, `gho_`,
`ghu_`, `ghs_`, `ghr_`, or `github_pat_` — is rejected when the file loads.
The error names the YAML path and never repeats the value, so it is safe to
paste into a bug report. Mapping keys are checked too: a token pasted where a
login or a repository name belongs is reported against its parent.

## Token behavior

Classic tokens report scopes through response headers. Octoform checks the
scopes the command it was given actually needs, and a missing reported scope
fails early with a remediation message rather than partway through a run:

| Command | Classic scopes |
| --- | --- |
| `audit`, `plan`, `apply`, `classify` | `repo` |
| `classify --apply`, `properties sync` | `repo`, `admin:org` |
| `edit` with `--repo` | `repo` |
| `edit` without `--repo` | `repo`, `admin:org` |
| `inspect members` | `read:org` |
| `inspect apps`, `members`, `ops members` | `admin:org` |
| `ops` on a repository | `repo` |
| `ops runners`, `ops interactions` on an organization | `admin:org` |
| `ops webhooks` on an organization | `admin:org_hook` |

`apply --plan` makes the same check as `apply`, before it compares anything with GitHub.
`inspect capabilities` needs `repo` to see private repositories, but a missing scope does
not stop it: it reports what GitHub answers.

Every command that contacts GitHub also warns when less than a tenth of the request limit
is left at its start.

A configuration with an [`organization` block](../configuration/organization.md)
also needs `admin:org` to apply it. That is not checked before the run: `plan`
and `apply` ask for `repo`, and GitHub refuses the individual writes a token is
not allowed to make.

Fine-grained tokens do not report classic scope headers. Their absence is
treated as unknown rather than missing; GitHub endpoint responses remain the
authority for permitted repositories and operations.

The token of a GitHub App has no user and no scopes. Octoform runs with it as the bot
account of the App; see
[tokens of a GitHub App](../getting-started/authentication.md#tokens-of-a-github-app).

Repository rulesets and administrative settings require suitable repository
administration permission. Capability checks do not grant permission and do
not infer authorization from a commercial plan name. Use
[`inspect capabilities`](inspect.md) to see what a token and account actually
support, with the evidence behind each answer.

## Exit codes

These classes keep their meaning in [every `1.x`](../releases/compatibility.md). A script may branch on them.

| Code | Contract |
| --- | --- |
| `0` | Success. Nothing needed changing, or everything requested was applied. |
| `1` | Drift found and not applied. `audit` reported findings, `plan` found executable changes, or a question was declined. |
| `2` | Usage or configuration error: unknown command or option, missing option value, invalid subcommand, an undeclared `--owner`, a `--repo` or `--type` that names nothing known, an option the command does not use, an unsupported Node.js version, or a configuration that does not load, invalid YAML included. Also a saved plan that failed verification, and an organization-only command run against a personal account. |
| `3` | Authentication or permission failure: a missing token, a missing scope, or a `401` or `403` from GitHub before anything was sent to be written. |
| `4` | One or more operations were blocked or refused, or something the run needed could not be read. Nothing that was blocked was attempted. Also destructive changes that were not authorized. |
| `5` | One or more operations failed, or the run itself failed. An exhausted rate limit, a token refused after something was sent to be written, and any unexpected error belong here. |

`--help` exits `0`. Since `1.6.0`, invoking the CLI without any argument prints the
same help and exits `0`; before, it exited `2`. Options without a command are still
a usage error, exit `2`.

### When accounts end differently

A run that reaches several accounts exits with the most severe status any of
them produced. From most to least severe:

`5` (failed), `3` (authentication), `2` (usage), `4` (blocked or unread),
`1` (changes pending), `0` (success).

The order is not numeric: an account the token is refused for outranks one that
only has blocked changes.

> [!NOTE]
> **Changed in 0.5.1**
>
> The meaning of each class is the same, and more situations now follow it. In
> `0.5.0` an unexpected error exited `1`, a repository that could not be read
> exited `5` from `plan` and could exit `0` from `apply`, and unreadable
> property values did not change the exit code of `audit` or `classify`.

For more detail than the exit code gives, use the [codes](../reference/codes.md) of the
JSON output. Never match on the text of a message: it can change in any release.

## JSON output

Every command accepts `--format json`. A run writes exactly one JSON document to standard
output, also when it fails. Everything meant for people goes to standard error, questions
included.

```json
{
  "schemaVersion": 2,
  "octoformVersion": "1.6.1",
  "command": "plan",
  "exitCode": 5,
  "owners": [
    {
      "owner": "example-org",
      "exitCode": 0,
      "result": { "changes": [], "blocked": [], "errors": [], "scanned": 12 }
    },
    {
      "owner": "example-personal",
      "exitCode": 5,
      "error": { "code": "github.unavailable", "message": "Service unavailable" }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Version of this format, independent of the package version |
| `octoformVersion` | The version that wrote the document |
| `command` | The command, with its subcommand |
| `exitCode` | The exit code of the process |
| `owners` | One entry for each account, in the order of the run. Always a list |
| `result` | At the top, for a command that works with no account, such as `config validate` |
| `error` | At the top, when the run ended before it reached any account |
| `warnings` | Notes that text output prints, each with a `code`. Absent when there are none |

An account has a `result`, an `error`, or both: `apply` can fail half way and still report
what it did. An account that `--fail-fast` did not run has the code `run.not-attempted`.

Errors, warnings and blocked changes carry a stable code. The
[list of codes](../reference/codes.md) explains each one.

Adding a field is a compatible change. Removing or repurposing one increments
`schemaVersion`. The document never contains a token, an authorization header, or private
file content. Its JSON Schema is `cli-output.schema.json`, attached to each
[release](https://github.com/hector-ae21/octoform/releases).

> [!WARNING]
> **Changed in 0.6.0**
>
> Version 1 of the document existed only for `plan` and `inspect`. Its `data` is now
> `owners[].result`, and one account is a list of one. See
> [how to move a script](../releases/updating-0.x.md#scripts-that-read-the-json-output).

## Reading terminal output safely

Repository names, descriptions, topics, and custom-property values are
writable by anyone with access to the account being audited, which is not
always the person running Octoform. Control characters in any of those are
escaped before they are printed, so a crafted value cannot emit escape
sequences that rewrite lines already on screen, hide a blocked change, or
imitate the confirmation prompt.

## Automation considerations

- Use `audit` or `plan` for pull requests and scheduled observation.
- Protect any `apply --yes` job with reviewed input, environment approval, and
  minimum token permissions. Prefer `plan --out` in the reviewing job and
  `apply --plan` in the protected one, so the job that mutates applies exactly
  what was reviewed. Add `--allow-destructive` only if it is meant to remove things.
- Capture output as operational evidence but redact repository details before
  sharing logs outside their intended audience.
- Do not treat human-formatted text output as a stable machine contract. Use
  `--format json`.

## Programmatic API

The package root exports configuration, observation, planning, classification,
apply, and reporting building blocks used by the CLI. Prefer the CLI unless an
integration owns authentication, complete observation, confirmation, result
formatting, and error handling. See the
[reference overview](../reference/index.md#programmatic-api) for the exported
surface.
