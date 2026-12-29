---
title: Vision
description: The problem Octoform 1.x solves, who it serves, what it does and does not do, and the constraints it works under.
---

## The problem

A repository template shapes the repositories that will exist. It does nothing
for the ones that already do, and those are where settings drift apart: a branch
rule missing here, a permission wider than intended there, and no record of what
the intention was.

GitHub's settings pages answer what a repository is like now. They do not answer
what it should be like, and they do not compare the two.

## The answer

Octoform keeps the intention in reviewed YAML, compares it with what GitHub
holds and shows the difference as a plan. It writes after somebody approves that
plan, or without asking when the run says `--yes`. Removing something needs its own
authorization.

| Statement | What it commits the product to |
| --- | --- |
| Review before mutation | `audit` and `plan` never write. `apply` shows its plan and asks first, unless the run says `--yes`. |
| Omission means unmanaged | A setting the policy does not mention is left as it is. |
| Uncertainty blocks changes | A value that could not be read is reported, not guessed. |
| Owner-neutral configuration | Names, types and conventions live in YAML, never in the source code. |
| Capability from evidence | What an account can use comes from GitHub's answers, not from the name of its commercial plan. |

## Who it is for

- People who maintain several repositories and want them to follow one policy.
- Organizations that need their own settings, teams and rulesets reviewed like
  code.
- Teams that separate the review of a change from its execution, in a pipeline
  or between people.
- Applications that need the same planning and applying as a library.

[Stakeholders](stakeholders.md) lists their concerns, and
[actors and use cases](actors-and-use-cases.md) the roles they play.

## Main features

| Feature | Use cases |
| --- | --- |
| Check, convert and explain a configuration without contacting GitHub | [UC-01](use-cases/validate-configuration.md), [UC-02](use-cases/migrate-configuration.md), [UC-03](use-cases/inspect-configuration.md) |
| Report what an account supports, who is in it, and which repositories break an audit rule, and which apps are installed | [UC-04](use-cases/inspect-capabilities.md), [UC-05](use-cases/audit-repositories.md), [UC-12](use-cases/inspect-members.md), [UC-17](use-cases/inspect-apps.md) |
| Plan and apply repository and organization settings | [UC-06](use-cases/plan-changes.md), [UC-08](use-cases/apply-plan.md) |
| Change one setting in the configuration and on GitHub with one command | [UC-18](use-cases/edit-configuration.md) |
| Save a plan for review and apply exactly that plan later | [UC-07](use-cases/save-plan.md), [UC-09](use-cases/apply-saved-plan.md) |
| Give repositories a type and record it as a custom property | [UC-10](use-cases/classify-repositories.md), [UC-11](use-cases/sync-properties.md) |
| Act once on a workflow, a run, a runner, a webhook delivery or an interaction limit | [UC-16](use-cases/run-operation.md) |
| Invite, remove or convert one organization member | [UC-13](use-cases/invite-member.md), [UC-14](use-cases/remove-member.md), [UC-15](use-cases/convert-member.md) |

One configuration can govern several accounts, personal or organization. The
settings it can manage are listed in the
[configuration reference](../../configuration/index.md).

## What it does not do

| Not done | Consequence |
| --- | --- |
| Create or delete repositories | A name in the configuration that GitHub does not have is not created. |
| Undo an apply | There is no rollback command. The way back is to correct the file and apply again. |
| Treat the file as an inventory | A resource that is not declared is not removed, and removal is written explicitly. The exception is a child team, which GitHub deletes with its parent: see [LIM-13](../verification/risks-and-limits.md#limits). |
| Overwrite files | A seed file is created when it is missing and never updated. |
| Decide who belongs to an organization from a file | Membership is changed by a command, one person at a time. |
| Run as a service | There is no server, database or schedule. A pipeline provides the schedule. |
| Manage what it does not list | Packages, projects and many other areas are outside this release. The [API surface](../../reference/github-api-surface.md) records each operation. |

## Constraints

- Node.js 22 or later for the npm package. Versions 22, 24 and 26 are tested. The
  executables and the container image include Node.js.
- GitHub.com only: no setting selects another API address.
- What a run can read and change is limited by its token and by GitHub's
  permissions.
- GitHub applies each request on its own. A group of changes is not a
  transaction.
- The product is maintained by one person, under the MIT license.

## Sources

[`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), [`CONTRIBUTING.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CONTRIBUTING.md), [`.github/SECURITY.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/SECURITY.md),
[`package.json`](https://github.com/hector-ae21/octoform/blob/v1.0.0/package.json) and [`src/cli-contract.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli-contract.ts) at version `1.0.0`.
