---
title: Domain model
description: Define every declared, observed, capability, planned, and applied concept in Octoform 1.0.
---

The domain separates desired configuration from observed GitHub state.
Planning produces an explicit `Change`; applying produces an outcome linked to
that change rather than mutating the desired or observed models in place.

![UML class diagram of configuration policy, account and repository observation, capability evidence, changes, saved plans and outcomes](../../../_assets/diagrams/domain-model.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/domain-model.puml)

## Declared-state concepts

| Concept | Definition |
| --- | --- |
| `Config` | One YAML document: one or more owners, named policies, precedence layers, classification, audit, and exclusions. Loading composes it into a `ResolvedConfig` with one `OwnerScope` per account. |
| `OrganizationPolicy` | Desired state for the account itself: profile, member policies, property definitions, organization rulesets, Actions settings, teams and role assignments. |
| `PolicySet` | Desired fields applicable at defaults, type, or named-repository scope, or shared as a named policy. |
| `RulesetPolicy` | One ruleset reduced to the fields Octoform manages, with its target, rules and bypass actors. |
| `BranchProtectionPolicy` | One branch's classic protection. |
| `AccessPolicy` | Who may reach one repository: collaborators by login, teams by slug. |
| `LabelPolicy`, `MilestonePolicy` | One collection entry, matched by name, optionally renamed or removed. |
| `EnvironmentPolicy` | One named environment: who approves, how long it waits, what may deploy, and its variables. |
| `ActionsPolicy` | How GitHub Actions works in one repository, with its variables. |
| `OrganizationActionsPolicy` | The same for the whole account, with its runner groups. |
| `FilePolicy` | One local-to-repository `create-if-missing` file declaration. |

The parts of a `PolicySet` that are resources of their own have these fields:

![UML class diagram of a policy set and its resources: access, rulesets, branch protection, labels, milestones, environments, Actions and files](../../../_assets/diagrams/policy-set-model.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/policy-set-model.puml)

The organization model has diagrams of its own, in
[the organization model](#the-organization-model).

## Observed-state concepts

| Concept | Definition |
| --- | --- |
| `OrganizationState` | The account as it stands: its settings, property definitions, teams, roles and rulesets, each independently readable or not. |
| `RepoState` | Inventory-level repository identity, visibility, archive status, default branch, metadata, and resolved type. |
| `RepoDetail` | `RepoState` plus requested current settings and optional structural resources needed by planning. |
| `RepoStructure` | Policy-driven observations of rulesets, protection, collaborators, invitations, team access, labels, milestones, property values, environments, branch and file existence, and workflows naming the default branch. |
| `CapabilityResult` | Whether an operation is `supported`, `unsupported`, `forbidden`, `unknown`, `not-applicable` or `temporarily-unavailable`, with the reason, the kind of evidence, and when it was observed. |

An unreadable setting is distinct from `null`. `null` can be a real GitHub
value, while unreadable means Octoform cannot establish current state safely.
The distinction is carried by one sentinel, and it does not matter which
transport failed to produce the value: a GraphQL read that failed narrows to
exactly the same unreadable state a REST read does.

## Planning and execution concepts

| Concept | Definition |
| --- | --- |
| `Change` | One difference: the account, optionally a repository, a key, an operation kind, a risk level, its prerequisites, current and desired values, plus an optional block or warning, each with a text and a [code](../../reference/codes.md), and an endpoint payload. |
| `AppliedChange` | The same change with its outcome: `applied`, `failed`, or `blocked` when a prerequisite failed and nothing was sent. |
| `PlanArtifact` | A saved plan, with the configuration path, actor, digests, version and expiry that later checks need. |
| `PlanArtifactOwner` | One account in a saved plan: its login, its numeric identity, its changes and its blocked changes. |

A change blocked while planning remains a `Change` with a reason, so reports
preserve intent. It has no `AppliedChange` because the applier never receives
it. A change that was accepted always ends with exactly one `AppliedChange`; one
that nothing reported on counts as failed.

The `risk` of a change is `normal`, `sensitive` or `destructive`. The type also
defines `cost`, which no change uses in this release.

See [state models](../behavior/state-models.md) for the lifecycle.

### A change need not belong to a repository

`Change.repo` is optional. A change to the account itself has no repository to
name, and inventing one would make it group and count as though it did — which
matters, because a repository really can be called the same thing as the
organization that owns it.

### Changes refer to each other

`prerequisites` names the changes a change waits for. It is what makes apply
order a property of the model rather than of the order the code happens to
call things in, and it is what lets a dependent be **blocked** when its
prerequisite failed instead of attempted against a resource that does not
exist. See [owner reconciliation](../behavior/owner-reconciliation.md).

## The organization model

![UML class diagram of an organization policy: profile, member policies, property definitions and organization rulesets with their repositories](../../../_assets/diagrams/organization-domain-model.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/organization-domain-model.puml)

Teams, roles and repository access refer to each other, so they have a diagram of
their own:

![UML class diagram of teams with parent and members, roles granted to teams and the repository access policy that grants to teams](../../../_assets/diagrams/organization-people-model.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/organization-people-model.puml)

Three relationships in these diagrams carry decisions worth stating.

**A team names its parent by slug**, which is why teams are a map keyed by slug
rather than a list. A list would make the reference point at a position instead
of at a name.

**A property definition and a property value are different classes.** The
organization defines; a repository answers. Neither half can stand in for the
other, and the same word twice is GitHub's.

**Team repository access hangs off the repository, not the team.** A team is
declared under the organization and granted access under `access.teams` in a
policy layer. Two places to declare one grant would be two places for them to
contradict each other.
