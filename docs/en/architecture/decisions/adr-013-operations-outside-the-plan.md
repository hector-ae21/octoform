---
title: "ADR-013: Keep operations outside the plan"
description: Why running a workflow, removing a runner and similar actions are commands that apply can never reach.
nav: ADR-013 Operations outside the plan
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.8.0` |
| Decision date | 2026-12-25 |

## Context

A policy describes how GitHub should be. `apply` can run it again at any time, because a state that
is already right needs no change. Some useful actions are not like that. Starting a workflow,
sending a webhook delivery again or removing a runner happens each time it is asked for. In a
file, each run would repeat it.

## Decision

These actions are commands, under `octoform ops`. Each one acts once on one named target, after
asking. They follow the exclusions of the configuration and take nothing else from it.

The code of the operations is separate from the code that plans and applies, and a check of the
source refuses any import from the second to the first. So `apply` cannot do an operation, whatever a
configuration or a saved plan says.

## Consequences

- Nobody can start a workflow by editing a policy.
- An operation has no plan to review. The question it asks is the review, and in a job, the review of
  the workflow file is.
- An operation is not repeated after a request without an answer, because that could do it twice.
- Doing the same to many targets takes one command each.

## Evidence

- [`src/operations/operation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/operation.ts), which asks and sends the one request
- [`scripts/verify-source-policy.mjs`](https://github.com/hector-ae21/octoform/blob/v1.0.0/scripts/verify-source-policy.mjs), the check of the imports
- [`operations.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/operations.test.ts)
