---
title: Credentials and permissions
description: Choose an Octoform credential and grant only the GitHub permissions required by the active policy.
---

The credential determines the maximum authority available to Octoform. Owner
roles, repository access, and feature availability may narrow that authority
further.

## Where the token comes from

Octoform searches exactly three places, in this order, and nothing else:

1. a token passed by a programmatic caller, either directly or through a token
   provider function;
2. `GITHUB_TOKEN`;
3. `GH_TOKEN`.

There is no credential field in the configuration model, and a secret is never
accepted as a command-line flag — process arguments are readable by other
processes on the same machine.

A value shaped like an issued GitHub token — `ghp_`, `gho_`, `ghu_`, `ghs_`,
`ghr_`, or `github_pat_` — written into a configuration file is rejected when
the file loads, before anything reaches GitHub. The error names the YAML path
and never repeats the value, so it is safe to paste into a bug report. Mapping
keys are checked as well, so a token pasted where a login or a repository name
belongs is caught and reported against its parent.

The secrets that a policy sets on GitHub are not in the configuration either. It names the
variable that holds each one; see [how a value is protected](../configuration/secrets.md#how-a-value-is-protected).

Tokens are held in memory for the life of the process. Nothing writes one to a
plan, a log, or an artifact.

## Interactive operation

A fine-grained personal access token is preferable to a classic PAT. Select
only the repositories being evaluated and begin with read permissions. Add a
write permission only when the reviewed policy contains that capability.

The CLI preflight checks the classic scopes the command it was given actually
needs:

| Command | Classic scopes |
| --- | --- |
| `init`, `audit`, `plan`, `apply`, `classify` | `repo` |
| `classify --apply`, `properties sync` | `repo`, `admin:org` |
| `inspect members` | `read:org` |
| `inspect apps`, `members`, `ops members` | `admin:org` |
| `ops` on a repository | `repo` |
| `ops runners`, `ops interactions` on an organization | `admin:org` |
| `ops webhooks` on an organization | `admin:org_hook` |

Those coarse scopes do not describe minimum fine-grained permissions. Applying
an [`organization` block](../configuration/organization.md) also takes
`admin:org`, which the preflight does not check: GitHub refuses the individual
writes instead.

## Automated operation

Use a [GitHub App](../automation/github-app.md) installation token. It lasts one hour, its
access is limited to the installation, and it does not belong to a person. Ask for read
permissions in jobs that only plan or audit, and for write permissions only in the
protected job that applies.

A token without a user works in every command. It runs as the bot account of its App, and
its [differences](../getting-started/authentication.md#tokens-of-a-github-app) matter most
for changes to teams and members.

Never accept a credential from a pull-request payload or configuration file.

## Permission families

GitHub evaluates distinct permission families. For a fine-grained token or a GitHub App,
these are the ones Octoform can need:

| Repository permission | What takes it |
| --- | --- |
| Metadata (read) | Every command: the repository, its collaborators and its property values |
| Administration | Settings, security, rulesets, branch protection, environments, collaborators, team access, autolinks, deploy keys, most Actions settings |
| Contents | Reading branches and files, creating them, and renaming the default branch |
| Workflows (write) | Creating a branch or a file that contains workflow files |
| Issues or Pull requests | Labels and milestones. Either is enough |
| Actions | Reading environments and the cache size; the OpenID Connect subject |
| Variables | Variables of a repository |
| Secrets | Actions secrets of a repository |
| Dependabot secrets | Dependabot secrets of a repository |
| Code scanning alerts (read) | Reading the AI scans of a repository. Changing them takes Administration |
| Environments | Variables and secrets of an environment |
| Webhooks | Webhooks of a repository |
| Pages | The GitHub Pages site. Writing also takes Administration |
| Custom properties | Writing property values |

| Organization permission | What takes it |
| --- | --- |
| Administration | The profile, member policies, Actions settings, Dependabot access, AI scans and rulesets. Rulesets take write even to read them |
| Members | Teams, their members, role assignment, team reviewers and the `members` commands |
| Custom organization roles (read) | Role assignment |
| Custom properties | Property definitions take admin access |
| Self-hosted runners | Runner groups |
| Variables | Variables of the organization |
| Secrets | Actions secrets of the organization |
| Dependabot secrets | Dependabot secrets of the organization |
| Webhooks | Webhooks of the organization |

GitHub may also ask for the account permission *Private repository invitations* (read) to
list pending invitations.

Grant only the ones the active policy needs. A read-only audit should not receive write
permissions because a future policy might need them.

A configuration with no [`organization` block](../configuration/organization.md)
and no `access.teams` needs almost none of the organization permissions. Bypass actors and
environment reviewers that are teams still take Members (read).

### The generated permission model

`permissions.json` is attached to every
[application Release](https://github.com/hector-ae21/octoform/releases/tag/v1.6.1)
and states, per route and per capability, which classic scope or fine-grained
profile it needs, and whether the route is a read or a write. It is not part of
the npm package.

It is generated from the same register the behavior is tested against, so it
is the authority rather than this page: duplicating it in prose would only
create somewhere for the two to disagree. Read it before deciding what a token
should be allowed to do.

The register also records what Octoform will **never** do, and why. Two groups:
operations that are irreversible in a way no plan can describe — deleting a
repository or an organization, transferring either — and operations beyond what
a personal access token can reach at all.

### Personal access token request review

An organization can approve, deny and revoke the fine-grained tokens of its members.
Octoform does not do it. Each review is a decision about one credential, not a state that a
file can declare. GitHub also accepts those requests only from a GitHub App.

## Token lifecycle

1. Issue the narrowest token for the owner and selected repositories.
2. Inject it through the process environment immediately before execution.
3. Disable shell tracing and ensure CI masking is active.
4. Run `audit` or `plan` before granting write access.
5. Remove the environment value after an interactive run.
6. Let short-lived installation tokens expire; rotate long-lived tokens on a
   documented schedule.
7. Revoke immediately if a value reaches a log, artifact, shell history,
   issue, or committed file.

Continue with [Secure automation](secure-automation.md) before exposing a
write-capable credential to a workflow.
