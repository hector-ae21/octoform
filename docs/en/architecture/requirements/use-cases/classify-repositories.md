---
title: UC-10 classifyRepositories()
description: Specification of the use case that proposes a repository type from ordered rules and writes it only when asked.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-10 |
| Name | `classifyRepositories()` |
| Primary actor | Repository operator |
| Goal | Learn which type each unclassified repository should carry, and optionally persist it |
| Precondition | A configuration resolves; a token is available |
| Successful postcondition | A proposal is reported; with `--apply`, accepted values are written as an organization custom property |
| Failure postcondition | Nothing is written; the reason is reported |
| Command | `octoform classify` |

## Specification diagram

![UML state diagram specifying the classifyRepositories conversation](../../../../_assets/diagrams/uc-classify-repositories.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-classify-repositories.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks which type each unclassified repository should carry |
| 2 | Octoform | Leaves out excluded, archived and already typed repositories, then evaluates the declared rules in order and stops at the first that matches |
| 3 | Octoform | Presents the proposal, the repositories no rule matched, and those it could not read; it writes nothing, because proposing is the default |
| 4 | Repository operator | Accepts the proposal as a report, or runs the use case again with `--apply` to persist it |
| 5 | Octoform | With `--apply`, shows what it would write and asks for confirmation, unless `--yes` replaces it |

## Order is part of the requirement

Rules are evaluated in declaration order and the first match wins. That makes
the order of the rules a decision the author is making, whether or not they
intend to: moving a broad rule above a narrow one silently changes what the
narrow one classifies. The proposal is reported before anything is written
precisely so that this is visible.

## Not knowing is not a match

If the recorded types cannot be read, nothing is proposed or written: which
repositories still need a type is unknown. If a file that a rule depends on
cannot be read, that repository is named and left out, because a later rule could
otherwise claim it by mistake. Both cases exit `4`.

<a id="-apply-asks-first"></a>
## `--apply` asks first

With `--apply` the proposals are printed, and written after a `y`. `--yes` replaces the
question, and is a usage error without `--apply`. Declining writes nothing. A write that
fails exits `5`.

> [!NOTE]
> **This changed in 0.6.0**
>
> `--apply` used to write without asking.

## How it ends

| Exit | Meaning |
| --- | --- |
| `0` | The proposals were printed, or written with `--apply`; or no repository needs a type |
| `1` | `--apply` was declined at the prompt |
| `2` | `--apply` cannot record a type for this account, or the configuration is not valid |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `4` | The recorded types, or a file that a rule needs, could not be read |
| `5` | A write failed, or the account could not be read for another reason |

## The alternate flow is account-shaped

`--apply` writes the value as an organization custom property. A personal
account does not have organization custom properties, so this alternate flow
does not exist there: the proposals are printed, nothing is written, and the run
exits `2` with the advice to copy them into the configuration. The same happens
on an organization when no `classify.property` is declared.
[`inspectCapabilities()`](inspect-capabilities.md) reports a declaration that
does not apply to an account before this use case is run.

A personal account can still be classified from local evidence and still use
repository rulesets; only the persistence step is unavailable.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingProposal` | The operator has asked for types | Establish the selection |
| `Evaluating` | Rules are being applied in order | Stop at the first match, and make the winning rule attributable |
| `Proposing` | The proposal is being presented | Write nothing unless persistence was requested and confirmed |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `classifyRepositories()` → `TYPES_PROPOSED`
- `CONFIGURATION_RESOLVED` → `classifyRepositories()` → `CONFIGURATION_RESOLVED`
  when the recorded types cannot be read, nothing needs a type, or `--apply` is
  asked of an account that cannot record one

Each run starts from the resolved configuration and reads GitHub again. Running
the proposal repeatedly is safe, because proposing writes nothing.

## Vocabulary

**Repository operator** asks, accepts, persists.
**Octoform** evaluates, proposes, writes only when asked. It never infers that
a proposal should be persisted because it was produced.

## References

- [`octoform classify`](../../../commands/classify.md)
- [Classification and audit](../../../configuration/classification-and-audit.md)
- [`syncProperties()`](sync-properties.md)
