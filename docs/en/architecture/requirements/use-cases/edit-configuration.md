---
title: UC-18 editConfiguration()
description: Specification of the confirmed use case that changes one setting in the configuration file and then on GitHub.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-18 |
| Name | `editConfiguration()` |
| Primary actor | Repository operator |
| Goal | Change one setting of a repository or of the organization, in the configuration and on GitHub |
| Precondition | The configuration loads and declares the account; the token can change the setting |
| Successful postcondition | The file declares the setting, and GitHub matches it |
| Failure postcondition | Nothing was written, or the file declares the setting and the next plan shows what is missing |
| Command | `octoform edit <action>` |

## Specification diagram

![UML state diagram specifying the editConfiguration conversation: the edit is prepared, planned, confirmed, written to the file and applied to GitHub](../../../../_assets/diagrams/uc-edit-configuration.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-edit-configuration.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Names one setting and its value, or one resource and what to do with it |
| 2 | Octoform | Finds the file that declares it, and prepares the edit in memory |
| 3 | Octoform | Refuses an edit that leaves the configuration invalid, that would have another effect than the one asked for, or that is in a file outside the folder of the configuration |
| 4 | Octoform | Plans the edited configuration, and keeps only the changes that the edit causes; refuses when one of them is blocked |
| 5 | Octoform | Shows the lines of the file and the changes on GitHub, and counts what was already pending |
| 6 | Repository operator | Confirms, or has already done so with `--yes`; a destructive change also takes `--allow-destructive`, or typing the login of the account |
| 7 | Octoform | Checks that neither the files nor the planned changes moved while it waited, and writes the file |
| 8 | Octoform | Applies the changes, and reports the outcome of each one |

## The file comes first

Two places have to change, and the command can stop between them. With the file first, what is left is a
difference that `plan` shows and `apply` finishes. With GitHub first, it would be a change that the next
`apply` undoes. [ADR-014](../../decisions/adr-014-edit-the-file-first.md) gives the decision.

## One edit, not one apply

Octoform compares two plans: one with the setting and one without it. What both have was pending
before, and stays pending. When GitHub takes a pending difference in the same request as the edit, the
edit is refused, because it could not be made alone.

## How it ends

| Exit | Meaning |
| --- | --- |
| `0` | Written and applied, or nothing to do |
| `1` | Declined at the prompt |
| `2` | The command line, the value or the edited configuration is not valid |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | The edit was refused, or a change is blocked |
| `5` | The file could not be written, or GitHub refused a change |

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `Preparing` | The edit exists only in memory | Establish that it means what was asked, and nothing else |
| `Planning` | The edited configuration is compared with GitHub | Separate what the edit causes from what was pending |
| `Asking` | Both differences have been shown | Say what cannot be undone |
| `Writing` | The file is being replaced | Leave the old file or the new one, never a part |
| `Applying` | The changes are being sent | Give each change one outcome |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `editConfiguration()` → `CHANGES_APPLIED`
- `CONFIGURATION_RESOLVED` → `editConfiguration()` → `CONFIGURATION_RESOLVED` when it is refused or
  declined, or there is nothing to do

## Vocabulary

**Repository operator** names, confirms.
**Octoform** finds, prepares, plans, shows, asks, writes, applies, reports. It never edits what several
repositories share, and never applies a change that the edit did not cause.

## References

- [`octoform edit`](../../../commands/edit.md)
- [`planChanges()`](plan-changes.md) and [`applyPlan()`](apply-plan.md), which it uses
- [`migrateConfiguration()`](migrate-configuration.md), the other use case that writes the configuration
