---
title: Use-case specifications
description: The nineteen Octoform 1.x use cases, each specified as a conversation with a primary actor, preconditions, and the states it can end on.
nav: Specification catalog
---

Each page below specifies one use case as a conversation: the actor asks,
Octoform answers, and the exchange ends on a state that appears in the
[operator context](../operator-context.md).

The specifications deliberately avoid implementation. They do not name modules
or output formatting; the
[use-case realizations](../../software/use-case-realizations.md) and the
[traceability matrix](../../verification/traceability-matrix.md) connect them to
the code and its tests. What they fix is the exchange itself:
what the actor must supply, what Octoform must say back, what it must not do,
and where the conversation can end.

## Catalog

The identifier of a use case is stable: it is never reused or renumbered, also
when a use case is withdrawn.

| ID | Use case | Primary actor | Contacts GitHub | Can write |
| --- | --- | --- | --- | --- |
| UC-01 | [`validateConfiguration()`](validate-configuration.md) | Policy author | No | No |
| UC-02 | [`migrateConfiguration()`](migrate-configuration.md) | Policy author | No | The configuration files, with `--write` |
| UC-03 | [`inspectConfiguration()`](inspect-configuration.md) | Repository operator | No | No |
| UC-04 | [`inspectCapabilities()`](inspect-capabilities.md) | Repository operator | Yes | No |
| UC-05 | [`auditRepositories()`](audit-repositories.md) | Repository operator | Yes | No |
| UC-06 | [`planChanges()`](plan-changes.md) | Repository operator | Yes | No |
| UC-07 | [`savePlan()`](save-plan.md) | Change reviewer | Yes | A plan file |
| UC-08 | [`applyPlan()`](apply-plan.md) | Repository operator | Yes | Yes |
| UC-09 | [`applySavedPlan()`](apply-saved-plan.md) | Change reviewer | Yes | Yes |
| UC-10 | [`classifyRepositories()`](classify-repositories.md) | Repository operator | Yes | Only with `--apply` |
| UC-11 | [`syncProperties()`](sync-properties.md) | Repository operator | Yes | Yes |
| UC-12 | [`inspectMembers()`](inspect-members.md) | Repository operator | Yes | No |
| UC-13 | [`inviteMember()`](invite-member.md) | Repository operator | Yes | Yes, one person |
| UC-14 | [`removeMember()`](remove-member.md) | Repository operator | Yes | Yes, one person |
| UC-15 | [`convertMember()`](convert-member.md) | Repository operator | Yes | Yes, one person |
| UC-16 | [`runOperation()`](run-operation.md) | Repository operator | Yes | Yes, one target |
| UC-17 | [`inspectApps()`](inspect-apps.md) | Repository operator | Yes | No |
| UC-18 | [`editConfiguration()`](edit-configuration.md) | Repository operator | Yes | Yes, and the configuration file |
| UC-19 | [`initConfiguration()`](init-configuration.md) | Policy author | Yes | A new configuration file |

`plan` and `apply` cover every declared setting. UC-18 changes one of them, in the file and
on GitHub, through the same plan. Six use cases write without going through a plan. UC-10 and UC-11 record repository types in one custom
property. UC-13, UC-14 and UC-15 change who is in the organization, one person at a
time. UC-16 acts once on one target, such as a workflow run. All of them show what they would write and ask, unless `--yes` replaces the
question. That is deliberate and is argued in each specification: an invitation is an
act addressed to a person, not a state that a file describes.

Everything the organization itself *holds* — its profile, member policies,
Actions settings, properties, rulesets, teams and roles — is planned like any other change, by
[`planChanges()`](plan-changes.md) and [`applyPlan()`](apply-plan.md).

## How to read a specification

Every page has the same sections:

| Section | What you find there |
| --- | --- |
| Use-case information | Who starts it, the command, what has to be true before, and what is true after it succeeds or fails |
| Specification diagram | The exchange from the request to the result, drawn as states |
| Detailed conversation | The same exchange as a table, turn by turn |
| Internal states | What Octoform is responsible for at each step |
| Connection with the operator context | What the operator holds before and after |
| Vocabulary | What the person does, and what Octoform does |
| References | The command and the configuration it needs |

Most pages also list the exit classes they can end on.

In every conversation, the person requests and decides; Octoform observes,
reports, and asks. It never decides for the operator, and never treats an omission
as an instruction.
