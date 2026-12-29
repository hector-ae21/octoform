---
title: Guides
description: Follow task-oriented Octoform workflows from reviewable planning to protected automation.
nav: Guides overview
---

Use these guides when you know the outcome you need and want a safe procedure
for reaching it. For exact field shapes and command behavior, use the
[reference](../reference/index.md).

<!-- cards -->

- **[Review and apply policy](plan-and-apply.md)**

  <a id="review-and-apply-policy"></a>
  Build a deterministic plan, interpret blocked operations, confirm deliberate
  changes, and recover from partial failure.

  [Open the plan and apply guide](plan-and-apply.md)

- **[Govern the organization itself](organization-governance.md)**

  <a id="govern-the-organization-itself"></a>
  Introduce Octoform to an account that already has repositories, people and
  teams, in an order where each step is reviewable on its own.

  [Open the organization guide](organization-governance.md)

- **[Verify against a test organization](test-organization.md)**

  <a id="verify-against-a-test-organization"></a>
  Prove convergence, idempotence and every refusal on an organization you can
  afford to throw away, before pointing Octoform at a real one.

  [Open the test-organization runbook](test-organization.md)

- **[Operate across several accounts](multi-account.md)**

  <a id="operate-across-several-accounts"></a>
  Introduce a second account, narrow a run before widening it, and read a report
  that spans more than one owner.

  [Open the multi-account guide](multi-account.md)

- **[Automate safely](../automation/index.md)**

  <a id="automate-safely"></a>
  Separate pull-request planning, scheduled observation, and protected mutation
  with credentials appropriate to each boundary.

  [Open the CI/CD automation guide](../automation/index.md)

- **[Start from a validated policy](../examples/index.md)**

  <a id="start-from-a-validated-policy"></a>
  Choose a focused configuration, download the original YAML, and adapt only the
  owner and repositories you intend to govern.

  [Browse validated examples](../examples/index.md)

<!-- /cards -->

## Find the right kind of answer

| When you need to... | Continue with... |
| --- | --- |
| Install Octoform and produce a first read-only plan | [Quick start](../getting-started/index.md) |
| Run a workflow, cancel a run or remove a runner | [`octoform ops`](../commands/ops.md) |
| Add or remove one person from an organization | [`octoform members`](../commands/members.md) |
| Understand omission, precedence, and blocked changes | [Core concepts](../concepts/index.md) |
| Diagnose an unexpected result | [Troubleshooting](../troubleshooting/index.md) |
| Look up an accepted field or CLI option | [Reference](../reference/index.md) |
| Evaluate runtime or trust boundaries | [Architecture](../architecture/index.md) |
| Select and protect a credential | [Security](../security/index.md) |
