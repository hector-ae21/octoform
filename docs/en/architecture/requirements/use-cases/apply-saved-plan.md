---
title: UC-09 applySavedPlan()
description: Specification of the use case that verifies a saved plan, reads GitHub again, and performs exactly the operations the plan records.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-09 |
| Name | `applySavedPlan()` |
| Primary actor | Change reviewer |
| Goal | Carry out exactly the plan that was approved, or refuse and say why |
| Precondition | A saved plan exists; the configuration it was made from is still at the recorded path; a token of the same actor, with sufficient permission, is available |
| Successful postcondition | Every recorded change ended with exactly one reported outcome |
| Failure postcondition | Nothing is written for any account when a check fails or GitHub moved: the reason is named and the run exits `2`. Declining exits `1`; a refused token exits `3`; an account whose login no longer exists exits `5`. |
| Command | `octoform apply --plan <path> [--config <path>]` |

## Specification diagram

![UML state diagram specifying the applySavedPlan conversation](../../../../_assets/diagrams/uc-apply-saved-plan.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-apply-saved-plan.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Change reviewer | Hands over a saved plan and asks for exactly the operations it records |
| 2 | Octoform | Checks what the file claims, and refuses at the first check that does not hold |
| 3 | Octoform | Shows the recorded changes, lists the destructive ones together, and asks for confirmation |
| 4 | Change reviewer | Authorizes the run, or declines. [Confirmation](apply-plan.md#confirmation-is-scoped-to-the-run) follows the same rules as without a saved plan |
| 5 | Octoform | Reads GitHub again for every account with recorded changes, and refuses the whole plan if one of them would no longer be sent unchanged |
| 6 | Octoform | Performs exactly the recorded operations, one account at a time |
| 7 | Change reviewer | Receives one outcome per change of the plan they approved |

## The checks on the file

A file that cannot be read, that does not have the shape of a saved plan, or that
holds a change or an account twice is refused before GitHub is contacted. So is a file
made with another configuration than the one given with `--config`. Octoform then asks GitHub who the token
belongs to, and refuses a classic token without the `repo` scope with exit `3`. Next it
asks which numeric identity each account has. A login that no longer
exists ends the run there, with exit `5`, because there is no identity to compare.
Then these checks run in order:

| Check | Reason reported | What a failure means |
| --- | --- | --- |
| Schema version | `unsupported-schema-version` | The file has a layout this release does not read |
| Octoform version | `octoform-version-mismatch` | Another version made the plan, and may have decided differently |
| Expiry | `expired` | The observation behind the plan is too old to act on |
| Authenticated actor | `actor-mismatch` | A different identity is applying than the one that planned, or the token exposes no identity |
| Account identity | `owner-identity-mismatch` | The login now belongs to a different account than the one that was planned against |
| Configuration sources | `source-digest-mismatch` | A contributing file changed after the plan was made, can no longer be loaded, or was not recorded |
| Resolved configuration | `config-digest-mismatch` | The configuration means something different now, however it is written |

> [!NOTE]
> **This changed in 0.5.1**
>
> The Octoform version is now one of the checks. Before, a plan made by one
> release could be applied by another.

## The check against GitHub

After the confirmation and before the first write, Octoform reads the recorded
accounts and repositories again and plans them again. That fresh plan is used
only to compare. The run is refused, for every account, when a recorded change:

- would now be sent with different content;
- would now copy a seed file whose content changed after the review;
- is no longer part of a plan, because GitHub already matches it or what it
  applied to is gone;
- can no longer be applied, because it is now blocked;
- waits for another change that would be applied and is not in the file;
- belongs to a repository that could not be read, or to an account the
  configuration no longer declares.

A new difference that the saved plan does not contain is not a reason to refuse,
and is not applied either: the plan is performed as approved, and the next plan
shows the rest.

> [!NOTE]
> **Available since 0.5.1**
>
> Earlier releases checked the file but did not read GitHub again.

A short interval remains between this reading and each write. A change made by
somebody else in that interval is not detected. See
[risks and limits](../../verification/risks-and-limits.md).

## The selection is the file

`--owner`, `--repo` and `--type` are refused together with `--plan`: the plan was
approved as a whole, and applying part of it would be a different plan.

## Why refusing is the feature

The purpose of the artifact is that the second command cannot exceed the
first. If a check could be waived, the approval would no longer bound the
execution and the separation of duties would be decorative. Refusal is
therefore the correct outcome, not an inconvenience: it means the world moved
and the approval no longer describes it.

The remedy is always the same. Plan again, review the new plan, hand over the
new artifact.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `PresentingArtifact` | The plan file has been supplied | Read it without trusting it |
| `Verifying` | The claims of the file are being checked | Refuse on the first that does not hold, and name it |
| `Confirming` | The recorded changes are being shown | Ask for more when something is removed, and treat any other answer as a refusal |
| `Rereading` | GitHub is being read again | Compare, and refuse the whole plan if one recorded change moved |
| `Executing` | Recorded operations are being attempted | Perform exactly what is recorded, no more |

## Connection with the operator context

- `PLAN_SAVED` → `applySavedPlan()` → `CHANGES_APPLIED`
- `PLAN_SAVED` → `applySavedPlan()` → `CONFIGURATION_RESOLVED` when a check
  does not hold, GitHub moved, or the confirmation is declined

This is the only transition in the context that crosses invocations, and the
artifact is what makes it possible.

| Exit | Meaning |
| --- | --- |
| `0` | Every recorded change was applied, or the plan had none |
| `1` | Declined at the prompt |
| `2` | The plan was refused, and nothing was written. A token without a login is refused here, because the recorded actor does not match. |
| `3` | There is no token, or GitHub refused it |
| `4` | The plan holds blocked changes, a change was not attempted because its prerequisite failed, or a destructive change was not authorized, and then nothing was written for any account |
| `5` | A change failed; or an account no longer exists or could not be read, and nothing was written |

## Vocabulary

**Change reviewer** hands over, receives.
**Octoform** verifies, asks, reads again, refuses, performs, reports. It never
replaces the approved plan with a fresh one, and does not negotiate a failed
check.

## References

- [`octoform apply`](../../../commands/apply.md)
- [`savePlan()`](save-plan.md), which writes the file this use case reads
- [`planChanges()`](plan-changes.md), which this use case includes to compare
- [Apply and verify](../../../getting-started/safe-apply.md)
