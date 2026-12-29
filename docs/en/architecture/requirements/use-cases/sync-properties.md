---
title: UC-11 syncProperties()
description: Specification of the write use case that converges an organization custom-property schema with the declared repository types.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-11 |
| Name | `syncProperties()` |
| Primary actor | Repository operator |
| Goal | Make the organization property schema and the explicitly declared repository values match the configuration |
| Precondition | The selected account is an organization; the configuration declares `classify.property` and at least one type; the token can write organization properties |
| Successful postcondition | Allowed values and declared assignments converged; each write reported separately |
| Failure postcondition | The reason is reported; nothing is assumed about unattempted writes |
| Command | `octoform properties sync` |

## Specification diagram

![UML state diagram specifying the syncProperties conversation](../../../../_assets/diagrams/uc-sync-properties.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-sync-properties.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks for the organization property schema to match the declared types |
| 2 | Octoform | Reads the property definition the organization currently carries, so that the fields the configuration does not declare survive the write |
| 3 | Octoform | Shows the allowed values and the repository types it would write, and asks for confirmation |
| 4 | Repository operator | Confirms, declines, or has already confirmed with `--yes` |
| 5 | Octoform | Writes the allowed values, then the types declared for named repositories that differ from the recorded ones, and reports each write separately |

## It asks before it writes

The use case shows what it would write and asks. `--yes` replaces the question, and an
unattended run needs it. Its scope is one
property: the allowed values come from the keys of `types`, and the recorded
values from `repos.<name>.type`. A definition that could not be read is not
written, because GitHub replaces the whole definition and the fields nobody read
would be lost.

> [!NOTE]
> **This changed in 0.6.0**
>
> Earlier versions wrote without asking.

## Omission is not deletion

A repository the configuration does not mention keeps whatever value it has.
The use case converges what was declared; it does not treat the configuration
as an exhaustive inventory of the organization. The list of allowed values is the
exception: it is set to exactly the declared types. This is the same boundary that
governs every other policy in Octoform, and it is stated here because a
schema-shaped operation is exactly where a reader is most likely to expect
otherwise.

## Permission is specific

An organization custom-property write needs `admin:org` on a classic token. A
missing reported scope fails early with a remediation message rather than
partway through a run. Custom properties are an organization feature, so this
use case does not apply to a personal account at all.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingSync` | The operator has asked for convergence | Establish the selection and the account kind |
| `Reconciling` | Declared values are being compared with the current schema | Consider only what the configuration declares |
| `Confirming` | The writes are being shown | Write nothing unless the answer is `y` or the run says `--yes` |
| `Writing` | Convergence is being attempted | Report each write separately, and leave undeclared repositories alone |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `syncProperties()` → `PROPERTY_SCHEMA_SYNCHRONIZED`
- `CONFIGURATION_RESOLVED` → `syncProperties()` → `CONFIGURATION_RESOLVED` when
  the account cannot support it, the confirmation is declined or a write fails

| Exit | Meaning |
| --- | --- |
| `0` | The definition and the declared values converged |
| `1` | Declined at the prompt |
| `2` | A personal account, no `classify.property`, or no `types` |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | The definitions or the recorded values could not be read |
| `5` | A write failed, or the account could not be read |

## Vocabulary

**Repository operator** asks, receives.
**Octoform** compares, converges, reports. It does not remove a value it was
not asked about.

## References

- [`octoform properties sync`](../../../commands/properties-sync.md)
- [Classification and audit](../../../configuration/classification-and-audit.md)
- [Credentials and permissions](../../../security/credentials-and-permissions.md)
