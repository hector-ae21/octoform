---
title: "ADR-012: One adapter for each resource family"
description: Why everything about a resource that Octoform manages lives in one adapter, behind a registry that checks them together.
nav: ADR-012 One adapter for each resource
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`src/resources/registry.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/registry.ts), `0.6.0`, 2026-12-24 |
| Decision date | 2026-12 |
| Documented in | Source comments |

## Context

What Octoform knew about one resource, such as a team or a ruleset, was spread over the
reader, the planner, the applier and the table of dependencies. Adding a resource meant
changing all of them, and nothing checked that they agreed. A resource could be read and
planned, and then missed by the code that sends it.

## Decision

Each family of resources has one adapter that declares its keys, reads, compares, writes and
states its order. A registry checks all of them when the program starts: every key has one
owner, and the order is possible. One engine takes them through every run and guarantees one
outcome for each change.

These rules hold for every adapter:

1. Comparing receives everything it needs. It never talks to GitHub.
2. What could not be read is marked as unreadable, never as an absent value, and a change that
   depends on it is blocked with the reason. The exception is a read that only tells what a change
   would break, as the workflow files do for a default branch rename or for code scanning default
   setup: the change is planned with a warning.
3. A write sends back what GitHub would otherwise reset, including what Octoform does not model.
4. Every change handed to the writing part comes back with exactly one outcome.
5. A payload is plain JSON, so a saved plan carries all that `apply` needs.
6. Every plan key belongs to exactly one adapter. The registry refuses two owners for a key, and a
   test refuses a key without one.

The registry order is the order of the writes, moved only as far as the stated dependencies require,
so the same plan always sends the same requests in the same order. A cycle or an unknown name is
refused when the registry is built. A family may also have one step for the whole account, for changes
of several repositories that can share a request. It runs before any repository and takes only changes
that wait for nothing in their repository and that nothing there waits for.

## Consequences

- A new resource is a folder and a line in the registry.
- The same tests run against every adapter: silence reads nothing, a failed read blocks and
  never guesses, a second plan after an apply is empty.
- Comparing stays free of network access, because only the reading and the writing parts
  receive a client.
- What several families need, such as resolving a name, lives in shared modules. An adapter
  that skips them repeats their mistakes, so a review has to look for it.
- Some families share one request: most repository settings travel in a single `PATCH`. They are one
  adapter that owns several groups of keys, because splitting them would cost requests and lose the
  shared outcome.
- Classic branch protection and repository rulesets are one adapter, since one branch must not be
  governed by both and the refusal reads both.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Keep the modules and write a checklist | Nothing fails when a step is missed |
| Classes with inheritance | The families share a contract, not an implementation. Plain objects that satisfy an interface are easier to test one function at a time |
| Plugins loaded at run time | Nobody has asked for third-party families, and loading code from a configuration that holds an administrator's token is a risk that would need its own decision |

## Evidence

- [`resource-conformance.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-conformance.test.ts) runs the common tests against every adapter
- [`resource-ownership.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-ownership.test.ts) checks that every key has one owner
- [`resource-engine.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-engine.test.ts) checks the order and the outcomes
