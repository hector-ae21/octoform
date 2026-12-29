---
title: Automation patterns
description: Separate read-only pull-request and scheduled workflows from protected Octoform mutation.
---

Automation intent determines the credential, command, approval boundary, and
meaning of success.

![UML activity diagram comparing pull-request planning, scheduled auditing, and protected application workflows](../../../_assets/diagrams/automation-pipelines.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/automation-pipelines.puml)

## Pattern comparison

| Pattern | Command | Credential | Mutation control |
| --- | --- | --- | --- |
| Pull-request validation | `plan` | Read-only for required repositories and settings | No apply step exists |
| Scheduled observation | `audit` | Read-only inventory access | Findings are reported and exit `1`, so the job fails on drift |
| Protected application | `apply --plan` | Minimum write permissions loaded only after approval | Trusted ref, the exact plan that was reviewed, protected environment, controlled logs |

A plan job can hand a saved plan to a later apply job: `plan --out` writes
a versioned artifact, and `apply --plan` performs exactly the operations it
records or refuses with the reason. The artifact is not cryptographically
signed, and does not try to be — it detects a plan that no longer matches the
world it was made in, through the Octoform version, the actor, each account's
numeric identity, the configuration and source digests, an expiry, and a second
reading of GitHub before the first write. It carries the same trust as
the configuration file beside it: both are ordinary files on disk.

Both jobs have to authenticate as the same account, because the plan records its
actor. Two tokens of one GitHub App are the same account, its bot, so the job that
plans can hold a read-only token and the job that applies another that writes.

Every job can decide on the exit class: `0` nothing to do, `1` changes or
findings, `4` something blocked or not read, `2`, `3` and `5` a problem with the
input, the token or the run. The
[execution contract](../../commands/execution-contract.md) defines them.

`apply` without `--plan` makes a new plan in its own run. With `--yes` it prints
that plan and writes at once, and the approval of an environment comes before the
job starts. Nobody reviews what is written, so `--yes` leaves destructive changes out
unless `--allow-destructive` is there too. Use `apply --plan` when a person has to
approve the exact changes.

Copy the supported workflows from the [CI/CD automation guide](../../automation/index.md).
