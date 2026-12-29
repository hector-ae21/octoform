---
title: UC-16 runOperation()
description: Specification of the confirmed use case that acts once on one named target of GitHub, outside any plan.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-16 |
| Name | `runOperation()` |
| Primary actor | Repository operator |
| Goal | Act once on one workflow, run, runner, webhook delivery, interaction limit or invitation |
| Precondition | The account is declared; the configuration does not exclude the repository; the token can act on the target |
| Successful postcondition | The action was sent once, or there was nothing to do |
| Failure postcondition | Nothing was sent, or it is stated that the action may have taken effect |
| Command | `octoform ops <area> <action>` |

## Specification diagram

![UML state diagram specifying the runOperation conversation](../../../../_assets/diagrams/uc-run-operation.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-run-operation.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Names one target and one action |
| 2 | Octoform | Refuses several accounts, a repository that the configuration leaves out, and one that was renamed |
| 3 | Octoform | Reads the target, and stops when it does not exist, is not in a state that allows the action, or already is as asked |
| 4 | Octoform | States what it will do, and what cannot be undone |
| 5 | Repository operator | Confirms, or has already done so with `--yes`; removing something also takes `--allow-destructive`, or typing the login of the account |
| 6 | Octoform | Sends the action once, and reports what GitHub answered |

## An event is not a state

Every other write of Octoform makes GitHub match a file. Running a workflow again has no such
file: done twice, it happens twice. So it is a command, and a plan can neither show it nor do it.
[ADR-013](../../decisions/adr-013-operations-outside-the-plan.md) gives the decision.

## No answer is not a failure

When GitHub does not answer, Octoform cannot know whether the action happened. It does not send
it again. It says so, and says where to look.

## Reading without acting

`ops runners list`, `ops webhooks deliveries` and `ops interactions show` stop after the third turn:
they print what they read. A delivery is listed without its content.

## How it ends

| Exit | Meaning |
| --- | --- |
| `0` | Sent, listed, or nothing to do |
| `1` | Declined at the prompt |
| `2` | The command line is not valid, or several accounts are declared and none is named |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | The operation was refused, or the target was not found |
| `5` | GitHub refused the action, or gave no answer |

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `NamingOneTarget` | One account and one target have been named | Establish that the configuration manages them |
| `Reading` | The target is being read | Stop when there is nothing to do or the state does not allow it |
| `Asking` | The action has been stated | Say what cannot be undone |
| `Acting` | The one request is being sent | Never send it twice |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `runOperation()` → `OPERATION_DONE`
- `CONFIGURATION_RESOLVED` → `runOperation()` → `CONFIGURATION_RESOLVED` when it is refused or declined,
  GitHub refuses it, there is nothing to do, or the action only reads

## Vocabulary

**Repository operator** names, confirms.
**Octoform** refuses, reads, states, asks, acts, reports. It never acts on more than one target, and
never does an operation as part of a plan.

## References

- [`octoform ops`](../../../commands/ops.md)
- [`inviteMember()`](invite-member.md), [`removeMember()`](remove-member.md) and [`convertMember()`](convert-member.md),
  which `ops members` also runs
- [Incidents and recovery](../../../security/incidents-and-recovery.md)
