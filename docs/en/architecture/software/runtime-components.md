---
title: Runtime components
description: Trace responsibilities and dependencies inside the Octoform 1.x Node.js process.
---

The component view separates interface adapters, application orchestration,
domain logic, configuration, and GitHub infrastructure. This makes the shared
path between the CLI and an integrating application explicit.

![UML component diagram of Octoform interfaces, application services, domain services, configuration services, GitHub infrastructure, and reports](../../../_assets/diagrams/runtime-components.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/runtime-components.puml)

The diagram leaves out some dependencies to stay readable. The CLI also loads the
configuration, opens the GitHub client and checks the token before it calls a
command service. The public exports also reach the configuration, the plan
artifact, the observer and the applier directly.

## Interface adapters

- **CLI parser and dispatcher** validates arguments, selects a command, checks
  authentication requirements, and translates completion into an exit code.
- **Public ESM exports** expose supported configuration, observation,
  classification, planning, apply, reporting, and type building blocks.
- **Reports** turn findings, changes, blocks, warnings, and outcomes into text for people or
  into the JSON document. Both escape or encode what comes from outside.

## Application services

The command-services component exposes configuration, audit, classification,
property synchronization, inspection, membership, plan, and apply operations and
owns their workflow order. `apply` depends on planning and retains the displayed
`Change[]`; it does not independently construct another desired-state diff.

Applying a saved plan is a separate service. It verifies the file, plans the
recorded selection again to compare it, and then hands the recorded `Change[]` to
the same execution step that `apply` uses.

## Operations

An operation does something once, such as inviting a person or running a workflow. All of them
share one sequence: find one target, refuse what the configuration leaves out, say what will
happen, ask, send one request. They produce no `Change` and go through no plan.

They live apart from the rest, in `src/operations/`. A build check refuses any import that would
let the plan reach them. See [`octoform ops`](../../commands/ops.md) and
[ADR-013](../decisions/adr-013-operations-outside-the-plan.md).

## Domain and configuration

- The loader composes imports and validates a normalized `Config`. One description of the
  configuration drives its validation, how its layers combine and the published schema.
- The selector establishes the repository set and filters.
- The resolver produces an effective `PolicySet` for one repository.
- The plan artifact module builds, reads and verifies a saved plan. It compares
  digests and identities; it does not contact GitHub.

## Resource engine

Everything a policy can manage belongs to one **resource family**: settings, labels, teams,
rulesets, Actions, and so on. One adapter holds everything about a family:

| Part of the adapter | What it does | Contacts GitHub |
| --- | --- | --- |
| Keys | Names the changes that are its own | No |
| Declared | Takes its part of the policy, or says there is none | No |
| Observe | Reads what GitHub holds | Yes, only when the policy declares something |
| Plan | Compares, and decides what is planned, warned or blocked | No |
| Apply | Sends its changes and answers with one outcome for each | Yes |
| Order | Says which families and which changes come first | No |

The registry lists the families in order. It refuses to start when two of them claim the
same key or the order is impossible. The engine takes the families through reading,
planning and applying, and it is the only place that knows about:

- the identity of a change, its risk and its prerequisites;
- the order of the writes, and [what a failure blocks](../behavior/owner-reconciliation.md);
- the reason a read failed, which it adds to the change that needed the value;
- the rule that each change ends with exactly one outcome.

[ADR-012](../decisions/adr-012-one-adapter-per-resource.md) explains why it is built this way.

## GitHub transports

Two transports reach GitHub. The Octokit client owns REST. A separate GraphQL transport
carries what REST cannot, such as four repository settings and the bot account of a GitHub
App. It turns its failures into the vocabulary of a REST status, so nothing above can tell
which transport could not read a value.

Both share one policy for failures. A read is repeated after a network or server error, and
a short rate limit is waited out. A write is never repeated after a failure that may have
happened after GitHub accepted it.

## Where each component lives

| Component | Source |
| --- | --- |
| CLI parser and dispatcher | [`src/cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts), [`src/cli/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/cli), [`src/cli-contract.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli-contract.ts), [`src/exit-status.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/exit-status.ts) |
| Public ESM exports | [`src/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/index.ts) |
| Reports | [`src/report/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/report), [`src/types/output.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/types/output.ts) |
| Command services | [`src/commands/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/commands) |
| Operations | [`src/operations/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/operations) |
| Configuration | [`src/config/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/config) |
| Plan artifact | [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts), [`src/config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts) |
| Resource engine and registry | [`src/resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts), [`src/resources/registry.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/registry.ts), [`src/resources/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/index.ts) |
| Resource adapters | One folder for each family in [`src/resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) |
| Dependency graph | [`src/core/dependencies.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/dependencies.ts) |
| Discovery and capability probes | [`src/github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts), [`src/github/capabilities.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/capabilities.ts) |
| Transports | [`src/transports/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/transports) |

The [use-case realizations](use-case-realizations.md) show these modules at work.
