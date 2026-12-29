---
title: "ADR-003: Block what cannot be proven"
description: Why Octoform reports a change as blocked instead of attempting it when its availability or current value is uncertain.
nav: ADR-003 Block what cannot be proven
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.1.0`, 2026-08-09 |
| Decision date | Not recorded |
| Documented in | Changelog and README |

## Context

GitHub does not always answer. A token may lack a permission, an endpoint may
return an unexplained `404`, or a service may be unavailable. A tool that takes
silence for "not there" plans changes from an answer it never got.

## Decision

A change is sent only when the current value was read and the operation is known
to be available. Otherwise it stays in the plan as blocked, with the reason, and
is never handed to the applier. An unreadable value is a value of its own, kept
apart from "absent" through every layer. The same rule applies while writing: a
change whose prerequisite failed is not attempted.

## Consequences

- A plan shows everything the policy asks for, including what will not happen.
- A run with blocked work or unread repositories ends on class `4`, so a pipeline
  notices.
- A temporary failure while reading blocks changes that would have been correct.
  Planning again resolves it.
- Release `0.5.1` corrected several reads that still took a failure for an
  absence.

## Evidence

- [`adversarial.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/adversarial.test.ts): "an unreadable setting blocks rather than being read as absent"
- [`reads.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/reads.test.ts): "only a 404 means a file is absent"
- [`exit-contract.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/exit-contract.test.ts): "a repository that cannot be read is class 4 for plan and apply"
- [`src/config/sentinels.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/sentinels.ts)
- [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.1`
