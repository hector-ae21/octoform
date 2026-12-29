---
title: "ADR-005: Bind a saved plan to digests and identity"
description: Why a saved Octoform plan records digests, identities, a version and an expiry, and why it is not signed.
nav: ADR-005 Bind a saved plan
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.4.0`, 2026-08-15 |
| Decision date | Not recorded |
| Documented in | Source comments, except why the plan is not signed |

## Context

Planning and applying in two steps means two observations. What a reviewer
approved can differ from what a later run would do: the file may have changed,
another account may be authenticated, or a login may now belong to somebody
else.

## Decision

`plan --out` writes the changes together with the actor, the numeric identity of
each account, a digest of each source file and of the resolved configuration, the
time of the observation and an expiry of one hour by default. `apply --plan`
checks each of them and refuses the file at the first mismatch, naming it. Since
`0.5.1` the Octoform version is checked too.

The file is plain JSON. It is neither signed nor encrypted.

## Consequences

- Review and execution can happen at different times and in different processes.
- A refused plan is never repaired. The remedy is to plan again.
- The checks detect that something moved. They do not prove who wrote the file,
  so its protection is that of the place where it is stored.
- The same GitHub account has to plan and apply.
- Paths are recorded as absolute, so both machines need the same layout.
- The content of seed files is not covered by the digests.

## Evidence

- [`plan-artifact.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/plan-artifact.test.ts): "a plan produced by another actor is refused, naming both identities"; "a configuration that no longer resolves the same way is refused"
- [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts): "a saved plan from another octoform version is refused"
- [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts)
- [`src/config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts)
