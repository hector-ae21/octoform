---
title: Operator context
description: The states an Octoform 1.x operator holds, and the use case that moves them between each one.
---

This is the model every use case is placed on. Each state is something the
operator holds; each transition is a use case with its own
[specification](use-cases/index.md).

![UML state diagram whose states are what an Octoform operator holds and whose transitions are named use cases, with one ending for each group of states](../../../_assets/diagrams/operator-context.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/operator-context.puml)

## States are held, not displayed

Octoform has no screens, so a state here is not a view. It is what the
operator has established and can act on. The operator of this model is whoever
runs the command: any primary actor of the
[actor catalog](actors-and-use-cases.md).

| State | What the operator holds |
| --- | --- |
| `NO_CONFIGURATION` | Nothing has been resolved. A file may exist, but it has not been proven to load. |
| `CONFIGURATION_RESOLVED` | A document that composes, validates, and names its accounts. No GitHub state has been read. |
| `CAPABILITIES_ESTABLISHED` | Evidence of what each selected account is and supports. |
| `FINDINGS_REPORTED` | Audit findings against observed metadata, with no desired state declared for them. |
| `PLAN_PRESENTED` | A plan on screen, valid for the observation that produced it. |
| `PLAN_SAVED` | A plan as a file, bound to the identity, the configuration and the Octoform version it was produced with. |
| `CHANGES_APPLIED` | One outcome per change: applied, failed, or blocked. Not a guarantee that every change succeeded. |
| `TYPES_PROPOSED` | Proposed repository types, recorded on GitHub only when `--apply` was requested. |
| `PROPERTY_SCHEMA_SYNCHRONIZED` | An organization property schema converged with the declared types. |
| `MEMBERSHIP_REPORTED` | Who is in the organization, and which of the people the configuration names are not. |
| `MEMBERSHIP_CHANGED` | One person invited, removed, or converted. Never more than one. |
| `INSTALLATIONS_REPORTED` | Which GitHub Apps are installed in the organization. |
| `OPERATION_DONE` | One action sent once to one target. |

## Why most states are terminal

Every state leads to the final state, and none leads back to
`CONFIGURATION_RESOLVED`. That is the honest shape for a command-line tool:
the process exits, and nothing is retained between invocations except what was
written to disk.

Two transitions therefore matter more than the rest, because they are the only
ones that carry work forward:

- `planChanges()` to `applyPlan()` happens **inside one invocation**. `apply`
  plans again and shows the result before asking, because the state observed a
  moment earlier may have moved.
- `savePlan()` to `applySavedPlan()` happens **across invocations**, and it is
  possible only because the plan was persisted. Review and
  execution can then be separated in time and between processes. Both have to
  authenticate as the same GitHub account, because the plan records its actor.

Every other apparent continuation — planning, then applying tomorrow from
memory — is not modeled because Octoform does not support it. A plan that was
not saved cannot be applied later.

## `MEMBERSHIP_CHANGED` is deliberately outside the plan

Three transitions reach it, and none of them goes through `PLAN_PRESENTED`.
That is a design decision rather than an omission: an invitation is an act
addressed to a person who is emailed about it, so it is confirmed one login at
a time, at the prompt or with `--yes`, rather than reconciled from a file. See
[`octoform members`](../../commands/members.md).

`runOperation()` reaches `OPERATION_DONE` for a similar reason: running a workflow again is an event,
and no file describes it.

Two other transitions write without a plan: `syncProperties()`, and
`classifyRepositories()` with `--apply`. Both write one custom property and nothing
else, after the same kind of confirmation.

`editConfiguration()` reaches `CHANGES_APPLIED` in one invocation, and it leaves the configuration file
changed too. It plans before it asks, and applies only what the edit causes.

Everything the organization *itself* holds — its profile, its member policies,
its properties, rulesets, teams and roles — does go through
`PLAN_PRESENTED`, because a setting that reaches every repository an account
owns should never be the one thing nobody saw a diff for.

`initConfiguration()` is the only one that needs GitHub to reach `CONFIGURATION_RESOLVED`. The others work on a file that
somebody wrote.

## Self-transitions are not idle

Three transitions return to the state they left, and each says something.

- `NO_CONFIGURATION` to itself on `validateConfiguration()`: the document did
  not load. The operator holds no more than before, and the command exits `2`.
- `NO_CONFIGURATION` to itself on `migrateConfiguration()`: there was nothing to
  convert, or writing was refused. No file changed, and the command exits `2`.
- `CONFIGURATION_RESOLVED` to itself on `inspectConfiguration()`: the resolved
  shape is printed and nothing is established beyond it.

The diagram draws the ending each GitHub-facing use case aims at. When one is
declined, refused or cannot be carried out, the operator is left on
`CONFIGURATION_RESOLVED`; that ending is drawn and explained in the
specification.

## Traceability

Use this model as the index. Follow a transition to its specification for the
conversation inside it, and follow a specification's outgoing arrows back to
the state they land on here.

A run can end in any state, and every command stops there: the diagram draws that
ending once for each group of states. The exit class says how it ended. Each
specification lists the classes of its use case, because they differ. Their
meanings are frozen for the whole `v0` line and are listed in the
[execution contract](../../commands/execution-contract.md).
