---
title: "ADR-002: Keep no local state"
description: Why Octoform reads GitHub in every run instead of keeping a record of what it did before.
nav: ADR-002 No local state
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.1.0`, 2026-08-09: `plan` compares the configuration with the actual settings |
| Decision date | Not recorded |
| Documented in | Only here |

## Context

A tool that remembers what it created can tell what to delete when a declaration
disappears. The price is a file that has to be stored, locked, shared between
people and pipelines, and repaired when it disagrees with reality.

## Decision

Octoform keeps no record between runs. Each run reads the state it needs from
GitHub and compares it with the configuration. The only file that carries work
from one run to another is a saved plan, which somebody asks for and which
expires.

## Consequences

- There is no state to back up, lock or leak, and any machine can run a plan.
- GitHub is the only source of truth, so a change made by hand is noticed.
- A resource that disappears from the file cannot be recognized as "created
  earlier". This fits [ADR-001](adr-001-omission-means-unmanaged.md): removal has
  to be written.
- A rename has to be declared with `rename_from`, because no memory connects the
  old name with the new one.
- Every run spends requests on reading, in proportion to what it examines.

## Evidence

- [`src/commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts)
- [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts)
- [`plan.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/plan.test.ts): "a rename without rename_from is refused, whatever layer declared it"
