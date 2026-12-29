---
title: System context
description: Understand how people, automation, applications, Octoform interfaces, and GitHub interact.
---

The context view treats Octoform as one software system while exposing its two
supported entry interfaces. It distinguishes caller intent from the governance
engine and GitHub's external authority.

![UML system context: operators and workflows use the CLI and applications the ESM API of an engine that calls the GitHub REST and GraphQL APIs](../../../_assets/diagrams/system-context.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/system-context.puml)

## Interaction paths

| Path | Request | Response |
| --- | --- | --- |
| Repository operator → CLI | Command, configuration path, filters, and optional confirmation | Human-readable findings, plan, outcomes, and process exit code |
| Automation workflow → CLI | Reviewed checkout, command options, environment token, and external approval | Job log and exit code |
| Integrating application → ESM API | Typed configuration, services, or domain inputs | Typed results, changes, and errors |
| Governance engine → GitHub REST API | Authenticated state reads and permitted mutations | State, response headers, status codes, and errors used as evidence |
| Governance engine → GitHub GraphQL API | The repository settings REST does not expose, and only when a policy manages one | Data and errors, reduced to the same vocabulary as a REST answer |

## System boundary

Octoform owns configuration composition, repository selection, policy
resolution, observation orchestration, deterministic comparison, confirmation,
grouped mutation, and reporting. It does not own GitHub authorization, plan
entitlements, repository history, CI approval policy, or rollback transactions.

One root configuration can declare several accounts under `owners`, which run one
at a time in declaration order. A configuration with a single root `owner` keeps
its meaning. Octoform talks to GitHub.com; there is no setting for another API
address.

The [deployment view](../software/deployment-view.md) places these elements on
machines, and the [container view](../software/container-view.md) names the
processes and files.
