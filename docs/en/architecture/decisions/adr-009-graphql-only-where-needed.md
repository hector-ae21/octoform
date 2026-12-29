---
title: "ADR-009: Use GraphQL only where REST cannot serve"
description: Why Octoform has a second transport to GitHub, what it is limited to, and how its failures are normalized.
nav: ADR-009 GraphQL only where needed
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.0`, 2026-08-16 |
| Decision date | Not recorded |
| Documented in | Source comments, except why REST stays the default |

## Context

Four repository settings can be read and changed only through GraphQL, and one
more, `features.discussions`, can be changed only there. A GraphQL answer can
carry data and errors together under HTTP `200`, which a REST client would take
for success.

## Decision

REST carries everything it can. GraphQL is used for those five settings, and only
when the policy manages one of them. A separate transport turns GraphQL failures
into the vocabulary REST failures already have, so that the planner blocks a value
for the same reason whichever transport could not read it. A read is repeated at
most twice, only for temporary failures and only when nothing arrived. A mutation
is never repeated.

## Consequences

- A configuration that manages none of the five sends no GraphQL request.
- The settings of one repository travel in one mutation, and share its outcome.
- There are two contracts to watch for changes instead of one.
- A mutation that ended in doubt is reported as failed, although it may have
  happened. Planning again shows the truth.

## Evidence

- [`github-client.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-client.test.ts): "a policy managing none of them never asks GraphQL at all"
- [`graphql.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/graphql.test.ts): "a partial response surfaces both halves instead of passing as success"; "a mutation is never retried, however transient the failure looks"
- [`apply.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/apply.test.ts): "every GraphQL-only setting travels in a single mutation"
- [`src/transports/graphql.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/transports/graphql.ts)
