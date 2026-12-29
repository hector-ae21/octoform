---
title: "ADR-006: Read GitHub again before applying a saved plan"
description: Why applying a saved Octoform plan plans the same selection again and refuses the whole file when something moved.
nav: ADR-006 Read again before writing
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.1`, 2026-12-24 |
| Decision date | Not recorded |
| Documented in | Changelog, which gives the behavior and not the reason |

## Context

The checks of [ADR-005](adr-005-bind-a-saved-plan.md) cover the configuration and
the identities. They say nothing about GitHub itself, which somebody can change
between the review and the execution. Until `0.5.1`, a saved plan could overwrite
such a change.

## Decision

After the confirmation and before the first write, Octoform reads the recorded
accounts and repositories again and plans them again. Each recorded change has to
appear in the fresh plan with the same content. If one does not, nothing is
written for any account and the run exits `2`. The fresh plan is used only to
compare; the recorded changes are what is sent.

## Consequences

- What is written is what was approved, against the state it was approved for.
- One moved value refuses the whole plan, including unrelated changes. Partial
  execution would be a plan that nobody approved.
- New differences that the plan does not contain neither block it nor join it.
- Applying a saved plan costs about as many reads as planning.
- A short interval remains between this reading and each write.
- An application that uses the exported functions has to do this reading itself.

## Evidence

- [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts): "a saved plan is refused whole when"; "nothing is written for the first owner when the second is stale"; "a change whose report reads the same is refused as sending something else"
- [`src/commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts)
