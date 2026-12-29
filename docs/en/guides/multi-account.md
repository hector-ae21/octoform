---
title: Operate across several accounts
description: Introduce a second account to an Octoform document, narrow a run, and read a report that spans more than one owner.
nav: Several accounts
---

A document that governs two accounts is not twice the risk of one, but it is
twice the blast radius of a mistake in a shared layer. This guide is about
keeping that shared layer honest.

## Add the second account

A single-owner file keeps its exact meaning in this release, so there is no
migration deadline. When you want the multi-account shape, move both accounts
under `owners` and leave what they share at the root:

```yaml title="octoform.yml"
version: 1

defaults:
  merge:
    delete_branch_on_merge: true

owners:
  example-org: {}
  example-personal: {}
```

[`octoform config migrate`](../commands/config.md) performs the conversion,
previewing by default and preserving your comments. See the
[multi-owner example](../examples/multi-owner.md) for a document that actually
uses the shape.

## Prove the accounts before you plan against them

```console
octoform config validate    --config octoform.yml
octoform inspect capabilities --config octoform.yml
```

The first is offline and needs no token: it catches an owner login that is not
a valid GitHub account before a run spends several requests discovering that
as a `404`. The second reports each account's kind, numeric identity, ruleset
availability, and whether `classify.property` is declared for a personal
account, which cannot have it. Pass `--strict` to turn that report into a failed
run. Anything else that only an organization can have shows up in `plan` as a
blocked change; see
[declarations that do not apply](../commands/inspect.md#declarations-that-do-not-apply).

An `organization` block at the root applies to every account in the file. Put it
under the one organization it is about.

## Narrow before you widen

Introduce a new shared layer against one account and one repository first:

```console
octoform plan --config octoform.yml --owner example-org --repo example-service
```

Then remove `--repo`, then remove `--owner`. The order matters because a
change to a root `defaults` or a root named policy reaches every account at
once, and the account you were not thinking about is the one that will
surprise you.

## Read a report that spans accounts

Accounts run one at a time, in declaration order, so their reports never
interleave. Three behaviors follow from that:

- By default a failure in one account does not stop the others. The run
  continues and reports every account's outcome. `--fail-fast`
  [stops after the first account that fails](../commands/index.md#stopping-at-the-first-failure)
  instead, and names the ones it did not run.
- The run's exit class is the
  [most severe class](../commands/execution-contract.md#when-accounts-end-differently)
  any account produced: `5`, `3`, `2`, `4`, `1`, `0`. A `4` does not tell you
  which account was blocked; the report does.
- With `--format json`, `data` is a list with one entry per account, including
  the ones that failed.

Bound the work inside an account with `--concurrency <n>`.

## Disambiguate a repository name

A bare `--repo` name that matches repositories under more than one selected
account is rejected rather than guessed at, and the error lists the qualified
forms:

```console
octoform plan --config octoform.yml --repo example-org/example-service
```

An `--owner` the configuration does not declare is rejected too, rather than
quietly resolving to every account except the one you meant.

## Where the shared layer bites

The failure mode worth rehearsing: a preset or a root policy changes, and
every importing account receives a different effective policy in the same
commit. Keep imported files in the same reviewed change as their roots, and
regenerate a plan for **each** account after a shared edit — not only for the
account that motivated it.

When the applier is not the reviewer, hand over a
[saved plan](../examples/reviewed-plan.md) instead of a command. Its
configuration digests are what catch a shared layer that moved between the
review and the run.
