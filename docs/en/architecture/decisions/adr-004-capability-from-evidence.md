---
title: "ADR-004: Decide capability from evidence"
description: Why Octoform asks GitHub whether a feature is available instead of deriving it from the name of the account plan.
nav: ADR-004 Capability from evidence
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.3.1`, 2026-08-12 |
| Decision date | Not recorded |
| Documented in | Changelog and README |

## Context

Some features depend on the commercial plan of an account. Before `0.3.1`,
Octoform blocked rulesets on every private repository of a personal account,
only because organization-wide rulesets do not exist there. That was wrong for
accounts whose plan or benefit includes them.

## Decision

Availability is decided from what GitHub answers for this account, repository and
token. For rulesets on a private repository, Octoform reads a branch-protection
endpoint with the same availability. The result carries a status, a reason, the
kind of evidence and the time. An answer that proves nothing is `unknown`, and
`unknown` is never treated as available.

## Consequences

- A new plan or benefit needs no new release.
- The planning modules do not see plan names: they do not import the GitHub
  client.
- Some decisions cost an extra request.
- An ambiguous answer blocks a change that might have worked.
- The plan name GitHub reports is still shown for information by `audit` and
  `inspect capabilities`.

## Evidence

- [`github-client.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-client.test.ts): "an existing branch protection proves private rulesets are available"; "an opaque not-found response is reported as unknown, not guessed as unavailable"
- [`no-plan-names-in-planning.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/no-plan-names-in-planning.test.ts): "pure planning modules never import the GitHub transport"
- [`src/github/capabilities.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/capabilities.ts)
