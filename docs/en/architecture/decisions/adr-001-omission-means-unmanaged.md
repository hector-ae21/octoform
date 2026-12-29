---
title: "ADR-001: Omission means unmanaged"
description: Why a setting that an Octoform policy does not mention is left alone instead of being reset or removed.
nav: ADR-001 Omission means unmanaged
---

<!-- cspell:words unmodelled -->

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.1.0`, 2026-08-09 |
| Decision date | Not recorded |
| Documented in | README and source comments |

## Context

A reconciler has to give a meaning to what its file does not say. If silence
means "off" or "delete", every setting changed by hand becomes an error to
correct, and a forgotten line becomes a deletion.

## Decision

A value that the policy does not declare is not compared and not changed. A
managed setting is on, off, or a value; `null` cancels an inherited value.
Removing a resource needs an explicit word: `none` for an access grant,
`mode: absent` for a label, milestone, team or property definition, and
`authoritative: true` for a list of people. GitHub deletes the child teams of a
team that is removed, declared or not: see
[LIM-13](../verification/risks-and-limits.md#limits).

## Consequences

- An empty configuration plans nothing.
- A policy can be adopted one setting at a time.
- Deleting a line stops managing something. It does not undo it, which surprises
  readers who expect the file to be an inventory.
- `audit` reports what its rules look for, not every setting. One rule applies
  without being declared: a repository without a type is a finding, unless
  `audit.require_type` is `false`.
- Where GitHub replaces a whole resource, Octoform has to read and send back what
  the policy does not mention.

## Evidence

- [`plan.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/plan.test.ts): "an unmanaged setting is never a change, however different"
- [`collection-boundaries.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/collection-boundaries.test.ts): "an entry the policy does not name is left alone"
- [`preserve-unmodelled.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/preserve-unmodelled.test.ts): "keeps them through a write, on a repository and ..."
- [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), "Why Octoform"
