---
title: Use-case realizations
description: Which Octoform 1.x modules carry out planning, applying, applying a saved plan, classifying and editing, and in what order.
---

A specification says what a use case promises. A realization shows which modules
keep the promise, and in what order they work. This page covers the five use
cases that shape the architecture; the others combine the same modules in simpler
ways, and the [traceability matrix](../verification/traceability-matrix.md) lists
them.

Module names are paths under `src/` in version `1.0.0`.

## UC-06 `planChanges()`

![UML sequence diagram of planning: load the configuration, find the repositories, read and plan each family of resources and print the report](../../../_assets/diagrams/realization-plan.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/realization-plan.puml)

| Module | Part it plays |
| --- | --- |
| [`cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts) | Parses the options, selects accounts, runs them one at a time, and turns results into an exit class |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Loads and composes the files, and resolves the policy of each repository |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Orders the work: discovery, organization, repositories; keeps what could not be examined apart |
| [`github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) | Finds the accounts and repositories, and asks the engine to read each one |
| [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Takes every resource family through reading and planning, and gives each change its identity and its prerequisites |
| [`resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) | Each adapter reads its part, marks what could not be read, and compares without network access |
| [`core/dependencies.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/dependencies.ts) | Records which change waits for which |
| [`report/format.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/report/format.ts) | Prints each change, escaping what GitHub returned |

The comparison cannot reach the network. That is what makes the same input
produce the same plan, and what lets the tests check decisions without GitHub.

[Specification](../requirements/use-cases/plan-changes.md)

## UC-08 `applyPlan()`

![UML sequence diagram of apply across the CLI, the commands, the resource engine and GitHub, from loading the configuration to one outcome per change](../../../_assets/diagrams/plan-apply-sequence.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/plan-apply-sequence.puml)

| Module | Part it plays |
| --- | --- |
| [`commands/apply.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply.ts) | Plans, shows the changes, asks, and passes on the same list it showed |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts) | Starts the engine for one account, and turns the outcomes into an exit class |
| [`commands/confirmation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/confirmation.ts) | Counts the changes by risk, and decides what the answer or the flags authorize |
| [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Hands each family its changes in dependency order, and blocks what waits for a failure |
| [`resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) | Each adapter groups the changes that share a request, and builds the bodies that keep what the policy does not mention |

Planning and applying share one path. `apply` has no comparison of its own, so it
cannot send something that a plan would not show.

[Specification](../requirements/use-cases/apply-plan.md) ·
[Order of the writes](../behavior/plan-and-apply.md#order-of-the-writes)

## UC-09 `applySavedPlan()`

![UML sequence diagram of applying a saved plan: read and verify the file, ask, plan the selection again, compare and execute the recorded changes](../../../_assets/diagrams/realization-apply-saved-plan.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/realization-apply-saved-plan.puml)

| Module | Part it plays |
| --- | --- |
| [`cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts) | Refuses the options that do not go with `--plan`, and passes the path on |
| [`commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts) | Orders the checks, asks, compares the fresh plan with the recorded one, and starts the execution |
| [`config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts) | Reads the file, checks its shape, and verifies version, expiry, actor, identities and digests |
| [`config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts) | Computes the digests over a canonical form |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Plans the recorded accounts and repositories again, for comparison only |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts), [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Send the recorded changes, as for UC-08 |

The writes go through the same execution as `apply`, so a saved plan and a direct
apply send the same requests in the same order.

[Specification](../requirements/use-cases/apply-saved-plan.md)

## UC-10 `classifyRepositories()`

![UML sequence diagram of classify: read recorded types and the files of each rule, evaluate offline and write only with the apply option](../../../_assets/diagrams/realization-classify.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/realization-classify.puml)

| Module | Part it plays |
| --- | --- |
| [`commands/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/classify.ts) | Reads what is recorded, selects what has no type, reports, and writes with `--apply` |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Says which repositories are excluded or already typed in the file |
| [`core/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/classify.ts) | Lists the files the rules need, and evaluates the rules without network access |
| [`github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) | Reads values and files, and writes the values in batches |

This use case writes without a plan. It shows the values and asks before it writes them,
and it writes only the custom property named in `classify.property`.

[Specification](../requirements/use-cases/classify-repositories.md)

## UC-18 `editConfiguration()`

![UML sequence diagram of edit: prepare the new text, check it in memory, ask, replace the file and execute only the changes of the edit](../../../_assets/diagrams/realization-edit.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/realization-edit.puml)

| Module | Part it plays |
| --- | --- |
| [`commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts) | Orders the steps, separates what the edit causes from what was pending, asks, and writes |
| [`commands/edit-resources.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit-resources.ts) | Turns the commands of teams, roles, access, properties and rulesets into edits of keys |
| [`config/edit/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/config/edit) | Finds the file, edits its text without touching the other lines, and checks that the result means only what was asked |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Loads the configuration with the new text in place of the file, without saving it |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Plans the three configurations. They share one set of answers from GitHub |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts), [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Send the changes, as for UC-08 |

The edit has no way of its own to change GitHub. It hands the changes to the same execution as `apply`.

[Specification](../requirements/use-cases/edit-configuration.md)
