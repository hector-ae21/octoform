---
title: UC-05 auditRepositories()
description: Specification of the read-only use case that reports which repositories fail the audit rules.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-05 |
| Name | `auditRepositories()` |
| Primary actor | Repository operator |
| Goal | Learn which selected repositories fail the audit rules |
| Precondition | A configuration resolves; a token is available. No audit rule has to be declared. |
| Successful postcondition | Every finding is reported against the repository that produced it; nothing was attempted |
| Failure postcondition | Discovery or observation failed and is reported; what could not be checked is never reported as clean |
| Command | `octoform audit` |

## Specification diagram

![UML state diagram specifying the auditRepositories conversation](../../../../_assets/diagrams/uc-audit-repositories.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-audit-repositories.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks which selected repositories fail the audit rules |
| 2 | Octoform | Discovers the selection and reads repository metadata, declaring no desired value for any of it |
| 3 | Octoform | Reports each finding against the repository that produced it, names the archived repositories it skipped, and says when recorded types could not be read |
| 4 | Repository operator | Reads the findings as evidence, not as a plan |

## What is checked

| Rule under `audit` | Finding | When it applies |
| --- | --- | --- |
| `require_type` | No type recorded | Always, unless it is `false` |
| `require_description` | No description | When declared, for the visibility it names |
| `require_topics` | No topics | When declared, for the visibility it names |
| `max_topics` | More topics than the limit | When declared |

A configuration without an `audit` block therefore still reports repositories
without a type, and exits `1` when there are any.

## A finding is not a change

This is the distinction the use case exists to protect. An audit rule declares
what is worth reporting, not what a repository should be. Nothing an audit
produces is ever passed to an applier, and no audit finding appears in a plan
unless a policy separately declares a desired value for that field.

## Untrusted input is escaped before display

Repository names, descriptions, and topics arrive from GitHub and are
controlled by whoever can edit them. Control characters in those values are
escaped in the report, so a crafted repository name cannot
rewrite the report around it.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingAudit` | The operator has asked, nothing has been read | Establish the selection |
| `Observing` | Repository metadata is being read | Read only what the rules are about |
| `Reporting` | Findings are being presented | Attribute every finding to its repository, and escape values GitHub controls |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `auditRepositories()` → `FINDINGS_REPORTED`

The state is reached whether or not anything was found. What differs is the
exit class:

| Exit | Meaning |
| --- | --- |
| `0` | Every rule was checked and nothing was found |
| `1` | There are findings |
| `2` | The configuration or the selection is not valid |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | The recorded types could not be read, so whether a repository lacks one is unknown |
| `5` | An account could not be read for another reason |

When findings and an unchecked rule happen together, `4` prevails: it is the more
severe class.

> [!WARNING]
> **This changed in 0.4**
>
> In the 0.3 line an audit with findings exited `0`. It now exits `1`, so
> drift gates a job directly. A pipeline that must not fail on findings has
> to handle that class deliberately.

## Vocabulary

**Repository operator** asks, reads, decides what to do about it.
**Octoform** discovers, observes, reports. It does not propose a remedy,
because no desired value was declared.

## References

- [`octoform audit`](../../../commands/audit.md)
- [Classification and audit](../../../configuration/classification-and-audit.md)
- [Authentication and exit codes](../../../commands/execution-contract.md)
