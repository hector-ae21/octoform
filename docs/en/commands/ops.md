---
title: octoform ops
description: Act once on a workflow, a run, a runner, a webhook delivery, an interaction limit or a member with Octoform.
nav: Operations
---

`ops` does one thing, once, to one target that you name. It is for events, such as running a
workflow again, that no configuration file can describe.

> [!NOTE]
> **Available since 0.8.0**
>

```console
octoform ops workflow dispatch --repo example-service --workflow deploy.yml --ref main
octoform ops run rerun --repo example-service --run 123456789 --failed
octoform ops runners list --owner example-org
octoform ops webhooks deliveries --repo example-service --url https://ci.example.com/github
octoform ops interactions limit --repo example-service --to contributors_only --for one_week
octoform ops members withdraw --owner example-org --user example-newcomer
```

## The rules every operation follows

- **It is never part of a plan.** `plan` does not show operations, and `apply` cannot do one.
- **One account.** If the configuration declares several, name one with `--owner`.
- **Only what the configuration manages.** The account has to be declared. A repository that is
  excluded, or that has `manage: false`, is refused. So is one that was renamed: use its present
  name.
- **It looks first.** The operation reads the target, says what it will do, and asks. When there
  is nothing to do, it says so and sends nothing.
- **It is sent once.** If GitHub gives no answer, the change may have taken effect. The message
  says where to look before you try again.

`--yes` replaces the question. Removing something also needs `--allow-destructive`; without
`--yes`, you confirm it by typing the login of the account.

Without `--repo`, `runners`, `webhooks` and `interactions` act on the organization.

## `ops workflow`

| Command | What it does |
| --- | --- |
| `dispatch` | Starts a run on a branch or tag, `--ref`. Without it, on the default branch |
| `enable` | Lets a disabled workflow start again |
| `disable` | Stops the workflow from starting until it is enabled |

`--workflow` takes the file name, such as `deploy.yml`, or the numeric id. Only an active workflow
that declares `workflow_dispatch` can be dispatched.

Repeat `--input name=value` for each input:

```console
octoform ops workflow dispatch --repo example-service --workflow deploy.yml \
  --input environment=staging --input dry_run=true
```

> [!WARNING]
> **An input is not a place for a secret**
>
> GitHub shows the inputs of a run to whoever can read the repository. An input that looks like
> a GitHub token is refused, and Octoform cannot recognize other credentials.

## `ops run`

| Command | What it does |
| --- | --- |
| `cancel` | Asks GitHub to stop a run that has not finished |
| `rerun` | Runs a finished run again. With `--failed`, only its failed jobs |

`--run` is the number in the address of the run. Before you confirm, check where the run comes
from: the question names the branch and the event, and the repository when it is a fork.

## `ops runners`

`list` shows the self-hosted runners: name, system, status, labels, and whether each is busy.

`remove` takes one runner out by its exact `--runner` name. It is refused while the runner has a
job, or when several have that name. The machine has to be registered again to come back.
Octoform does not register runners, and never asks GitHub for a registration token.

## `ops webhooks`

`deliveries` lists the last 30 deliveries of the webhook with that `--url`. `redeliver` sends one of
them again:

```console
octoform ops webhooks redeliver --repo example-service \
  --url https://ci.example.com/github --delivery 12345678901
```

The content of a delivery, its headers and the answer of the receiver are never printed. Printed
addresses leave out the query and any credentials.

## `ops interactions`

A limit decides for some time who can comment, open issues or open pull requests in a public
repository.

| Command | What it does |
| --- | --- |
| `show` | Prints the limit in force and when it ends |
| `limit` | Sets one. Needs `--to` and `--for` |
| `clear` | Removes it |

| Option | Values |
| --- | --- |
| `--to` | `existing_users`, `contributors_only`, `collaborators_only` |
| `--for` | `one_day`, `three_days`, `one_week`, `one_month`, `six_months` |

A limit on the organization replaces those of its repositories, and reaches all its public
repositories, the ones the configuration excludes too. While it lasts, a repository cannot have
its own.

To limit how many pull requests one person can have open, all the time, use the
[pull request cap](../configuration/interactions.md) of the configuration.

## `ops members`

`invite`, `remove` and `convert` are the [`members`](members.md) commands with another name. `invite` takes `--role` too.

`withdraw` cancels the invitation of one login. An invitation sent to an email address has no
login: cancel it on GitHub.

## Exit codes

| Code | When |
| --- | --- |
| `0` | It was done, or there was nothing to do |
| `1` | You declined, or nobody answered; nothing was sent |
| `2` | The command line or the configuration is not valid, or several accounts are declared and none is named |
| `3` | The token is missing, lacks a scope, or was rejected |
| `4` | The operation was refused, or the target was not found |
| `5` | GitHub refused the change, or gave no answer |

With `--format json`, the result says what was asked for and what was found, with a
[stable code](../reference/codes.md) when something stopped it.

## Permissions

| Operation | Permission of the token |
| --- | --- |
| `workflow`, `run` | Actions, on the repository |
| `runners` | Administration on the repository, or Self-hosted runners on the organization |
| `webhooks` | Webhooks, on the repository or the organization |
| `interactions` | Administration, on the repository or the organization |
| `members` | Members, on the organization |

A classic token needs `repo` for a repository. For an organization it needs `admin:org`, and
`admin:org_hook` for its webhooks.
