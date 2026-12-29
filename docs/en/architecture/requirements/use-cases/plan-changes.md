---
title: UC-06 planChanges()
description: Specification of the read-only use case that compares resolved policy with observed GitHub state and sorts every candidate into one category.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-06 |
| Name | `planChanges()` |
| Primary actor | Repository operator |
| Goal | Learn what would change, for an explicit policy and a deliberately narrow selection |
| Precondition | A configuration resolves; a token is available |
| Successful postcondition | Every candidate is sorted into exactly one category and presented; GitHub is unchanged |
| Failure postcondition | Discovery or observation failed; the run reports it and applies nothing |
| Command | `octoform plan` |

## Specification diagram

![UML state diagram specifying the planChanges conversation](../../../../_assets/diagrams/uc-plan-changes.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-plan-changes.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks what would change, for an explicit policy and a narrow selection |
| 2 | Octoform | Resolves policy, discovers the selection, and reads the account and each selected repository |
| 3 | Octoform | Sorts every candidate into exactly one category, and names what it skipped or could not examine |
| 4 | Octoform | Presents the plan and changes nothing |
| 5 | Repository operator | Confirms scope, current values, desired values, warnings, and blocked work before acting |

## The categories

Each difference between the policy and GitHub falls into exactly one category:

| Category | Meaning | What the operator does |
| --- | --- | --- |
| Change | Observed and desired values differ, and the change can be sent | Confirm repository, field, current value, and desired value |
| No change | They already agree | Nothing |
| Blocked | Availability or current state cannot be proven, or performing it would be unsafe | Correct access, applicability, or policy, then plan again |

A change can carry a **warning**: it is available and has a known consequence, so
the operator resolves or explicitly accepts it.

Two further results are about a whole repository rather than about one
difference:

| Result | Meaning |
| --- | --- |
| Not examined | The repository, or the type its policy depends on, could not be read. Nothing is planned for it and the run ends on class `4` or worse. |
| Skipped | The repository is archived and the policy does not unarchive it. GitHub refuses every write to it, so it is named and not read further. |

Blocked work stays in the report. It is never removed, never counted as
convergence, and never handed to the applier.

> [!NOTE]
> **Available since 0.4.1**
>
> The per-account counts are exclusive so they sum to the number scanned,
> which files a repository that is both changed and blocked under `changed`.
> The number of repositories carrying blocked work is therefore stated
> alongside the totals, so the summary cannot understate what the plan
> cannot apply. See [`octoform plan`](../../../commands/plan.md).

## A narrowed run leaves the account out

With `--repo` or `--type`, the changes to the organization itself are left out and
the run says so. They do not belong to any repository, so including them would
make a deliberately narrow run wider than it reads.

## Reading order across accounts

When a configuration declares several accounts, they run one at a time in
declaration order, so their reports never interleave. A failure in one does not
stop the rest by default; `--fail-fast` stops after the first that failed or
was refused, and names the accounts it did not run. The run's exit class is the
most severe any account produced.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingPlan` | The operator has asked, nothing has been read | Establish policy and selection before spending a request |
| `Observing` | GitHub state is being read | Tell a value that could not be read apart from one that is not there |
| `Classifying` | Candidates are being sorted | Put every candidate in exactly one category, and never leave one uncategorized |
| `Presenting` | The plan is being shown | Show blocked work as part of the plan, not as an aside |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `planChanges()` → `PLAN_PRESENTED`

The exit class distinguishes what was found. When several apply, the most severe
prevails:

| Exit | Meaning |
| --- | --- |
| `0` | Nothing needs doing |
| `1` | Executable changes were found |
| `2` | The configuration or the selection is not valid |
| `3` | There is no token, it lacks a scope, or GitHub refused it for an account |
| `4` | Something is blocked, or a repository could not be examined |
| `5` | An account could not be planned for another reason |

## Vocabulary

**Repository operator** asks, confirms, narrows.
**Octoform** resolves, observes, classifies, presents. It never attempts and
never silently drops a candidate it could not categorize.

## References

- [`octoform plan`](../../../commands/plan.md)
- [`savePlan()`](save-plan.md) for the reviewable artifact
- [`applyPlan()`](apply-plan.md), which includes this use case
