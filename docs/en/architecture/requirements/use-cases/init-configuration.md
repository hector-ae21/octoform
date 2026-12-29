---
title: UC-19 initConfiguration()
description: Specification of the use case that writes a first Octoform configuration from what an account already has.
---

> [!NOTE]
> **Available since 1.1.0**
>

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-19 |
| Name | `initConfiguration()` |
| Primary actor | Policy author |
| Goal | Start from a file that describes the account as it is, instead of an empty one |
| Precondition | A token can read the account, and nothing exists at the path of the new file |
| Successful postcondition | A configuration exists whose plan is empty. GitHub has not changed |
| Failure postcondition | No file was written. GitHub has not changed |
| Command | `octoform init` |

## Specification diagram

![UML state diagram specifying the initConfiguration conversation](../../../../_assets/diagrams/uc-init-configuration.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-init-configuration.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Policy author | Names one account and, optionally, some repositories and the families to add |
| 2 | Octoform | Refuses a path that already exists, before it asks GitHub for anything |
| 3 | Octoform | Reads each family and writes it down as the configuration would declare it |
| 4 | Octoform | Plans that configuration, and takes out what would propose a change |
| 5 | Octoform | Writes the file, and names what it left out with the reason |
| 6 | Policy author | Reads the file, and deletes what should not be managed |

## Why it plans before it writes

A file that describes the account almost correctly is worse than none: its first `apply` would change
settings that nobody decided to change. The empty plan is the proof that the file and the account say the
same. What cannot pass that proof is left out, and [what is left out is not managed](../../decisions/adr-001-omission-means-unmanaged.md).

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingInitial` | The author has named the account | Accept one account, and refuse to overwrite |
| `Reading` | The account is being read | Never take a failed read for an empty value |
| `Checking` | The file is planned before it exists | Take out what would propose a change, or write nothing |

## Connection with the operator context

- `NO_CONFIGURATION` → `initConfiguration()` → `CONFIGURATION_RESOLVED`

## Vocabulary

**Policy author** names, reads, deletes.
**Octoform** reads, plans, writes one local file. It does not decide which settings should be managed.

## References

- [`octoform init`](../../../commands/init.md)
- [Selection and precedence](../../../configuration/selection-and-precedence.md)
- [Credentials and permissions](../../../security/credentials-and-permissions.md)
