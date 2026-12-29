---
title: UC-07 savePlan()
description: Specification of the use case that turns a reviewed plan into a verifiable artifact so approval and execution can be separated.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-07 |
| Name | `savePlan()` |
| Primary actor | Change reviewer |
| Goal | Turn a plan into an artifact that can be reviewed now and carried out later, unchanged |
| Precondition | A plan can be produced for the selection |
| Successful postcondition | An artifact exists on disk recording the operations and the identity they were produced under |
| Failure postcondition | No artifact is written, and the account that could not be planned is named |
| Command | `octoform plan --out <path>` |

## Specification diagram

![UML state diagram specifying the savePlan conversation](../../../../_assets/diagrams/uc-save-plan.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-save-plan.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Change reviewer | Asks for a plan that can be reviewed now and carried out later |
| 2 | Octoform | Plans as usual, then records the identity the plan was produced under |
| 3 | Octoform | Writes the artifact and gives it an expiry, one hour by default |
| 4 | Change reviewer | Reviews the file and hands it to whoever, or whatever, will apply it |

## What the artifact records

The artifact is a JSON file. Besides the changes and the blocked changes of each
account, it records what [`applySavedPlan()`](apply-saved-plan.md) checks before
acting:

- the **schema version** of the file and the **Octoform version** that wrote it;
- the **authenticated actor** the plan was produced as;
- each account's **numeric identity**, which is stable across renames;
- the **time of the observation** and the **expiry**;
- a **SHA-256 digest of every configuration source file** that contributed;
- a **SHA-256 digest of the resolved configuration** itself, computed over a
  canonical form so that reordering keys is not treated as a change.

Recording both digests is deliberate. The source digest catches an edited
file; the structural digest catches a document that means something different.

For each [seed file](../../../configuration/files.md) that a policy copies, the plan
records the path, the size and a digest, not the content. A seed file that changes after
the review makes the saved plan stale.

The file is neither signed nor encrypted, and it holds no key. The digests show
that the configuration changed since the plan was made. They do not prove who wrote the
file, and somebody who can rewrite it can also recompute them.

## What is saved, and when nothing is

| Situation | Result |
| --- | --- |
| Every selected account was planned | The artifact is written |
| An account could not be planned | Nothing is written, and the account is named |
| A repository could not be read | The artifact is written without changes for it, and the repository is named |
| The token exposes no login | Nothing is written: there is no actor to bind the plan to |
| The path cannot be written | Nothing is saved, and the error is reported |

The run ends on the class of the plan, with two exceptions. A token that exposes no
login ends it on `2`, and a path that cannot be written ends it on `5`.

## Why the problem is worth an artifact

Planning and applying separately means two observations and two plans, and
nothing forces them to agree. The gap between them is where an unreviewed
change gets in. The artifact closes it by making the second command refuse
anything the first did not describe.

## Handling

The artifact carries no credential. It is written whole or not at all, and only its
owner can read it where the platform supports file modes, also when it replaces a file
that allowed more. Octoform refuses a path that holds anything but a regular file. The
artifact does name private repositories and
their settings, so it deserves the same care as the configuration: it is not
a build log attachment.

The expiry exists because a plan describes an observation, and observations
go stale. `--expires-in <minutes>` narrows the window.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingArtifact` | The reviewer has asked for a durable plan | Accept a destination and an optional expiry |
| `Recording` | Identity is being captured alongside the operations | Record enough to detect a moved world later, and no credential |
| `HandingOver` | The artifact has been written | Make the file reviewable on its own |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `savePlan()` → `PLAN_SAVED`
- `CONFIGURATION_RESOLVED` → `savePlan()` → `CONFIGURATION_RESOLVED` when no
  artifact could be written

Work can continue from two states of the context, `PLAN_PRESENTED` and
`PLAN_SAVED`. Only `PLAN_SAVED` survives the process exiting.

## Vocabulary

**Change reviewer** asks, reviews, hands over.
**Octoform** plans, records, writes. It does not sign the artifact and does not
claim the artifact proves who reviewed it.

## References

- [`octoform plan`](../../../commands/plan.md)
- [`applySavedPlan()`](apply-saved-plan.md)
- [Trust and data boundaries](../../../security/trust-and-data.md)
