---
title: Architecture decisions
description: The decisions that shape Octoform 1.x, with their consequences and evidence.
nav: Decision overview
---

These records explain the decisions that a reader of the code would otherwise
have to guess. Each one says what the situation was, what was decided, what
follows from it, good and bad, and where the evidence is.

| Record | Decision | In short |
| --- | --- | --- |
| [ADR-001](adr-001-omission-means-unmanaged.md) | Omission means unmanaged | Silence in a policy changes nothing |
| [ADR-002](adr-002-no-local-state.md) | Keep no local state | GitHub is read in every run |
| [ADR-003](adr-003-block-what-cannot-be-proven.md) | Block what cannot be proven | Uncertainty is reported, not attempted |
| [ADR-004](adr-004-capability-from-evidence.md) | Decide capability from evidence | GitHub answers, not plan names |
| [ADR-005](adr-005-bind-a-saved-plan.md) | Bind a saved plan to digests and identity | A stale file is refused; it is not signed |
| [ADR-006](adr-006-read-again-before-writing.md) | Read GitHub again before applying a saved plan | One moved value refuses the whole plan |
| [ADR-007](adr-007-membership-outside-the-plan.md) | Keep organization membership outside the plan | One person per command, never from a file |
| [ADR-008](adr-008-order-from-prerequisites.md) | Derive apply order from prerequisites | Dependents of a failure are blocked |
| [ADR-009](adr-009-graphql-only-where-needed.md) | Use GraphQL only where REST cannot serve | Five settings, one shared vocabulary |
| [ADR-010](adr-010-no-rollback-command.md) | Offer no rollback command | The way back is a new plan |
| [ADR-011](adr-011-no-ecosystem-special-cases.md) | Keep ecosystem knowledge out of the code | Types are defined by the configuration |
| [ADR-012](adr-012-one-adapter-per-resource.md) | One adapter for each resource family | Reading, comparing and writing a resource live together |
| [ADR-013](adr-013-operations-outside-the-plan.md) | Keep operations outside the plan | An event is a command, never a line of a policy |
| [ADR-014](adr-014-edit-the-file-first.md) | Edit the configuration first, and then GitHub | What is left after a failure is a difference that a plan shows |
| [ADR-015](adr-015-compare-the-contract.md) | Compare every change with the recorded contract | A test fails when `1.x` would break something |

## How these records were made

ADR-001 to ADR-011 cover decisions that are older than these records:

- **In place of a date**, each one gives the first public release or document that
  shows the decision.
- **The reason** is the one that the code, the changelog or the documentation
  gives. Where they give none, the record says so and describes the problem.
- **Alternatives** are not listed.

A new decision gets the next number. A decision that is replaced keeps its record
and its number, with a link to the one that replaces it.
