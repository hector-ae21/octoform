---
title: Architecture
description: Navigate the requirements, software structure, behavior, state, trust, and delivery views of Octoform 1.0.
nav: Architecture overview
---

These views explain how Octoform `1.x` turns reviewed YAML into observable,
planned, and explicitly confirmed GitHub operations. They describe the released
system, at version `1.0.1`, which governs an account as well as its repositories.
GitHub Actions settings, environments, secrets and webhooks are managed too.

Every diagram is rendered locally from versioned PlantUML source. The public
site serves static SVG files and sends neither documentation content nor source
code to an external diagram service.

## Where to start

| If you want to | Read |
| --- | --- |
| Decide whether Octoform fits | [Vision](requirements/vision.md), then [risks and limits](verification/risks-and-limits.md) |
| Know exactly what a command promises | [Use-case specifications](requirements/use-cases/index.md) |
| Review its security | [Trust and data flow](trust/trust-and-data-flow.md), [deployment view](software/deployment-view.md), and the [security requirements](requirements/supplementary-specification.md#security) |
| Change or embed the code | [Runtime components](software/runtime-components.md), [use-case realizations](software/use-case-realizations.md), and the [decisions](decisions/index.md) |
| Check a claim | [Traceability matrix](verification/traceability-matrix.md) |

## Requirements views

| Artifact | Purpose |
| --- | --- |
| [Requirements overview](requirements/index.md) | List the requirements pages, what each one answers, and an order to read them in. |
| [Vision](requirements/vision.md) | State the problem, the audience, the features, what is left out, and the constraints. |
| [Stakeholders](requirements/stakeholders.md) | Relate the people with an interest in the outcome to the requirement that answers it. |
| [Glossary](requirements/glossary.md) | Define each term once. |
| [Actors and use cases](requirements/actors-and-use-cases.md) | Define each human, automation, application, and external-system role and the individual goals they pursue. |
| [Operator context](requirements/operator-context.md) | Place every use case on one state model: what the operator holds, and which use case moves them. |
| [Use-case specifications](requirements/use-cases/index.md) | Specify each use case as a conversation, with preconditions and the states it can end on. |
| [Supplementary specification](requirements/supplementary-specification.md) | List the business rules and quality requirements, each with its evidence. |
| [System context](requirements/system-context.md) | Show how those actors enter through the CLI or ESM API and how Octoform reaches GitHub. |

## Software structure

| Artifact | Purpose |
| --- | --- |
| [Container view](software/container-view.md) | Locate the Node.js process, local inputs, credential boundary, transport, output, and GitHub state. |
| [Runtime components](software/runtime-components.md) | Explain responsibilities and dependencies inside the process. |
| [Domain model](software/domain-model.md) | Define declared, observed, capability, planned, and applied concepts. |
| [Deployment view](software/deployment-view.md) | Place the process, files, credentials and connections on machines and services. |
| [Use-case realizations](software/use-case-realizations.md) | Show which modules carry out the use cases that shape the architecture. |
| [Architecture decisions](decisions/index.md) | Record what was decided, what follows from it, and the evidence. |

## Behavior and state

| Artifact | Purpose |
| --- | --- |
| [Configuration loading](behavior/configuration-loading.md) | Trace recursive imports, relative paths, composition, and validation. |
| [Policy resolution](behavior/policy-resolution.md) | Resolve defaults, type policy, named overrides, `null`, and management boundaries. |
| [Repository selection](behavior/repository-selection.md) | Explain owner-aware discovery, exclusions, filters, archive handling, and observation scope. |
| [Plan and apply](behavior/plan-and-apply.md) | Sequence reads, planning, confirmation, grouped mutation, and results. |
| [Owner reconciliation](behavior/owner-reconciliation.md) | Reconcile the account itself, and derive apply order from a dependency graph rather than from written order. |
| [State models](behavior/state-models.md) | Follow configuration, individual changes, and organization membership through their complete lifecycles. |

## Trust and delivery

| Artifact | Purpose |
| --- | --- |
| [Trust and data flow](trust/trust-and-data-flow.md) | Identify credential, configuration, network, GitHub, and logging boundaries. |
| [Automation patterns](delivery/automation-patterns.md) | Separate pull-request planning, scheduled auditing, and protected apply. |
| [Release pipelines](delivery/release-pipelines.md) | Follow an application release, and see how the documentation is published. |

## Verification

| Artifact | Purpose |
| --- | --- |
| [Traceability matrix](verification/traceability-matrix.md) | Connect each use case and requirement to its source and tests, and show the gaps. |
| [Risks and limits](verification/risks-and-limits.md) | List what can go wrong or fall short, and what reduces it. |

## Cross-cutting safety properties

1. Omission means unmanaged, not disabled or deleted.
2. Unreadable state remains distinguishable from an absent value, whichever
   transport failed to read it.
3. Capability comes from GitHub evidence, not hard-coded plan names.
4. `apply` sends the changes it displayed in that run. `apply --plan` sends the
   changes recorded in the file, or none of them.
5. Blocked changes remain reportable and never reach the applier.
6. Endpoint groups can fail independently; successful groups are not rolled
   back automatically.
7. Undeclared rulesets, environments, branches, files, teams, property
   definitions, labels and milestones are not deleted. Removal is stated. GitHub
   makes one exception: deleting a team deletes its child teams, and the plan does
   not name the ones that the configuration does not declare under it.
8. A change whose prerequisite failed is blocked, not attempted.
9. Some removals are refused because they could leave nobody able to undo them:
   the only organization owner, and several kinds of access of the account the run
   is authenticated as. [The account the run uses](behavior/owner-reconciliation.md#the-account-the-run-uses)
   lists what is guarded and what is not.
10. Every accepted change ends with one outcome: applied, failed, or blocked.

The [supplementary specification](requirements/supplementary-specification.md)
states these properties as requirements, with their evidence.

The [audited behavior baseline](../reference/v0.3.1-baseline.md) records the
published package and API evidence of an earlier release.
