---
title: UC-03 inspectConfiguration()
description: Specification of the offline use case that shows the fully resolved Octoform configuration for a selection.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-03 |
| Name | `inspectConfiguration()` |
| Primary actor | Repository operator |
| Goal | See what a selection will actually be governed by, without inferring it from a plan |
| Precondition | A configuration file exists and resolves |
| Successful postcondition | The final resolved shape has been presented; nothing in it can be shaped like a credential |
| Failure postcondition | Nothing is presented; a configuration or selector error is reported, and the run exits `2` |
| Command | `octoform inspect config` |

## Specification diagram

![UML state diagram specifying the inspectConfiguration conversation](../../../../_assets/diagrams/uc-inspect-configuration.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-inspect-configuration.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks what a repository will actually be governed by |
| 2 | Octoform | Resolves the selection offline, with the same guarantee `validateConfiguration()` makes: no token, no network |
| 3 | Octoform | Prints the final resolved shape, optionally wrapped in the versioned JSON envelope |
| 4 | Repository operator | Compares the resolved shape against what they expected to be managed |

## Two questions

"What will apply?" is answered for a whole account. "Why did this win?" is answered for one repository, since
`1.1.0`: with `--repo`, each value names the layer and the file that decided it.

It stays offline, so it does not know a type that is only stored on GitHub. The operator can give it. See
[where each value comes from](../../../commands/inspect.md#where-each-value-comes-from).

## Why nothing is redacted

A configuration that contains a value or a key shaped like an issued
credential does not load, in this use case or in any other. The refusal happens
before there is a result to print, and it names the location without repeating
the value. The output is therefore complete, not filtered. It still names
private repositories, so treat it like the configuration itself.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingResolved` | The operator has asked for the resolved view | Accept a selection without contacting anything |
| `Resolving` | Layers are being folded in | Produce exactly the shape a GitHub-facing command would use |
| `Presenting` | The result is being shown | Print the shape the other commands use, without an interpretation of it |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `inspectConfiguration()` → `CONFIGURATION_RESOLVED`

The self-transition is accurate: the operator learns something but holds
nothing new. No GitHub state was read, so no capability, repository, or
identity has been established.

## Vocabulary

**Repository operator** asks, compares.
**Octoform** resolves, presents. It reports a shape, never a
recommendation about that shape.

## References

- [`octoform inspect`](../../../commands/inspect.md)
- [Selection and precedence](../../../configuration/selection-and-precedence.md)
- [Credentials and permissions](../../../security/credentials-and-permissions.md)
