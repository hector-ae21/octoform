---
title: UC-08 applyPlan()
description: Specification of the confirmed-write use case that plans again, asks, and then attempts exactly the displayed operations.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-08 |
| Name | `applyPlan()` |
| Primary actor | Repository operator |
| Goal | Converge a selection the operator has already planned and understood |
| Precondition | A configuration resolves; a token with sufficient permission is available |
| Successful postcondition | Every executable change ended with exactly one reported outcome |
| Failure postcondition | Declined, blocked, or failed; what succeeded is not rolled back |
| Command | `octoform apply` |

## Specification diagram

![UML state diagram specifying the applyPlan conversation](../../../../_assets/diagrams/uc-apply-plan.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-apply-plan.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks to converge a selection they have already planned |
| 2 | Octoform | Plans again and displays the result, because the state observed a moment ago may have moved |
| 3 | Octoform | Counts the changes by risk, lists the destructive ones together, and asks for confirmation of exactly the displayed operations, once per account |
| 4 | Repository operator | Authorizes that run, or declines. A plan that removes something is authorized by typing the login of the account |
| 5 | Octoform | Attempts each independent endpoint group and gives every change one outcome: applied, failed, or blocked |

## Confirmation is scoped to the run

The answer authorizes the operations that were just displayed, for that
invocation. It is not a standing approval, and it does not carry to the next
run. Any other answer declines and exits without mutation.

| The plan | Accepted answer | Unattended |
| --- | --- | --- |
| Removes nothing | `y` | `--yes` |
| Has a destructive change | The login of the account, or `y` when the run says `--allow-destructive` | `--yes` together with `--allow-destructive` |

With `--yes` alone, an account whose plan has a destructive change gets no change at
all, and the run exits `4`. See
[destructive changes](../../../commands/apply.md#destructive-changes).

`--yes` replaces the prompt, not the review. It belongs only in a path where
configuration review, plan retention, credential scope, and environment
approval already do the work the prompt was doing.

## Ordering and partial failure

Octoform groups settings that share a GitHub endpoint, so those settings
succeed or fail together in one request. A default-branch rename runs before
rulesets, missing branches and seed files, so they use the declared branch name.
Classic protection for a branch that does not exist yet is blocked in the plan and
needs a second run.

A change whose recorded prerequisite failed is not attempted, and is reported as
blocked with what it waited for.
[Where the graph stops](../../behavior/owner-reconciliation.md#where-the-graph-stops)
lists the prerequisites. Independent groups are attempted even when another group
fails. A failure
therefore does not imply that everything was rolled back — there is no
rollback. Recovery is to plan again, observe the resulting state, and decide
from there.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingApply` | The operator has asked to converge | Establish policy and selection |
| `Presenting` | A fresh plan is being displayed | Show what will be attempted now, not what was planned earlier |
| `Confirming` | Authorization is being requested | Ask for more when something is removed, and treat any other answer as a refusal |
| `Executing` | Operations are being attempted | Report each outcome separately, and never claim an unattempted operation succeeded |

## Connection with the operator context

- `PLAN_PRESENTED` → `applyPlan()` → `CHANGES_APPLIED`
- `PLAN_PRESENTED` → `applyPlan()` → `CONFIGURATION_RESOLVED` when declined

The first transition happens inside a single invocation: `applyPlan()` includes
`planChanges()`, which is why `PLAN_PRESENTED` is reached first.

| Exit | Meaning |
| --- | --- |
| `0` | Every change was applied, or there was nothing to apply |
| `1` | Declined at the prompt |
| `2` | The configuration or the selection is not valid |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | Something was blocked, a repository could not be examined, or a destructive change was not authorized |
| `5` | A change failed, or an account could not be planned |

When several apply, the most severe prevails, in the order `5`, `3`, `2`, `4`, `1`,
`0`.

## Vocabulary

**Repository operator** asks, authorizes, declines.
**Octoform** plans, displays, asks, attempts, reports. It never applies
anything it did not display, and never retries on the operator's behalf.

## References

- [`octoform apply`](../../../commands/apply.md)
- [`planChanges()`](plan-changes.md), which this use case includes
- [Operate plan and apply safely](../../../guides/plan-and-apply.md)
