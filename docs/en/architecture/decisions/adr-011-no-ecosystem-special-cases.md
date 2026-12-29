---
title: "ADR-011: Keep ecosystem knowledge out of the code"
description: Why Octoform has no built-in idea of what a library, a plugin or an application is.
nav: ADR-011 No ecosystem special cases
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CONTRIBUTING.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CONTRIBUTING.md), first in `0.1.0`, 2026-08-09 |
| Decision date | Not recorded |
| Documented in | Contribution guide |

## Context

A governance tool grows out of concrete repositories, and it is easy to teach it
their conventions: one rule for plugins, another for packages. Every such rule
makes the tool useful to one group and strange to the next.

## Decision

The code never tests for an ecosystem, platform or convention. Types are names
that the configuration chooses. Classification rules look at the visibility of a
repository and at the files the configuration names. When something cannot be
expressed, the configuration model is extended instead.

## Consequences

- A personal account and an organization run the same program with a different
  file.
- There are no ready-made policies in the product. Examples and shared imports
  take that place.
- Every type has to be described by its user.
- Nothing enforces the rule automatically; it depends on review.

## Evidence

- [`CONTRIBUTING.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CONTRIBUTING.md), "The one rule about the codebase"
- [`classify.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/classify.test.ts): "a rule with an empty condition is a catch-all"
- [`src/core/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/classify.ts)
