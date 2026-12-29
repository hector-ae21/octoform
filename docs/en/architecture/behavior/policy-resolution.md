---
title: Policy resolution
description: Resolve Octoform defaults, type policy, repository overrides, tri-state values, and management boundaries.
---

Resolution produces one effective `PolicySet` for a selected repository. It
operates field by field after document composition and type discovery.

![UML activity diagram showing root and owner defaults, resolved type, named repository overlay, null cancellation, collection replacement, and manage false](../../../_assets/diagrams/policy-resolution.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/policy-resolution.puml)

## Precedence

```text
defaults -> owners.<login>.defaults -> types.<resolved-type> -> repos.<repository-name>
```

Each layer first folds in the named `policies` it lists, in list order, and then
its own keys over them.

How a value combines with the one inherited from a wider layer depends on what
it is:

| Declared | Effect on the inherited value |
| --- | --- |
| A single value | Replaces it |
| `null` | Cancels it, so the field is not managed |
| Nothing | Preserves it |
| A list of resources, such as `rulesets` or `labels` | Replaces the whole list |
| `access` or `properties` | Merges entry by entry; `null` cancels one entry |
| An empty block | Says nothing, and preserves it |

A repository whose type comes from a custom property that could not be read has no
known policy. It is reported as not examined instead of being resolved without
its type.

`manage: false` terminates desired-state planning for the repository but keeps
inventory and audit visibility. Exclusion happens earlier in repository
selection and removes the repository completely.

See [selection and precedence](../../configuration/selection-and-precedence.md)
for the complete customer-facing configuration contract.
