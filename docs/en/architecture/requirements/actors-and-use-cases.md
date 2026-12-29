---
title: Actors and use cases
description: The roles that interact with Octoform 1.x and the individual goals each one can reach.
---

An actor is a role, not a person. One human can be a policy author in the
morning and a change reviewer in the afternoon; separating the roles is what
makes it possible to say which authority each goal actually needs.

## Actor catalog

| Actor | What the role does | Authority it needs |
| --- | --- | --- |
| Policy author | Writes and composes the configuration, and proves it loads before anyone spends a credential on it. | None. Every goal in this role is offline. |
| Repository operator | Chooses scope, interprets plans, and owns interactive confirmation. | A token whose reach is no broader than the operation. |
| Change reviewer | Reviews a specific plan and hands it over, so that the approval and the execution are separable in time. | The plan and its application need the same GitHub account; applying needs write access. |
| Automation workflow | Runs a predefined command with no ability to answer a prompt. | Whatever the platform grants it, bounded by branch and environment protections. |
| Integrating application | Calls the exported TypeScript functions directly. | Owns authentication, invocation, and error handling itself. |
| GitHub API | Supporting actor, through REST and GraphQL. The authority on account identity, visible repositories, current state, permissions, and the outcome of every mutation. | Not applicable; it is the system being governed. |

The GitHub API is a supporting actor rather than a primary one: it never
initiates anything. It appears in the [system context](system-context.md) and
in the structural views, and is left out of the goal diagrams below so the
goals stay readable. The [stakeholders](stakeholders.md) page relates these roles
to the people whose concerns they carry.

## Offline configuration work

Nothing in this view contacts GitHub or reads a token, which is what makes
these the cheapest checks to put in front of a pull request.

![UML use-case diagram connecting a policy author and a repository operator to offline Octoform configuration goals](../../../_assets/diagrams/actors-and-use-cases.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/actors-and-use-cases.puml)

`migrateConfiguration()` and `inspectConfiguration()` both include
`validateConfiguration()`, because neither can convert or explain a document
it has not first resolved.

## GitHub-facing governance

An arrow to a group means that the actor reaches every use case in it.

![UML use-case diagram of an operator and a reviewer with five groups of goals: reads, planned change, repository typing, membership and operations](../../../_assets/diagrams/governance-use-cases.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/governance-use-cases.puml)

`initConfiguration()` belongs to the group that only reads, because GitHub does not change. It writes one local
file, and it plans that file before it does.

Four relationships connect planning and applying:

- `applyPlan()` **includes** `planChanges()`. Applying is never a separate
  mutation path; it plans again and shows the result first.
- `savePlan()` **extends** `planChanges()`. Saving is optional behavior on
  top of planning.
- `applySavedPlan()` **includes** `planChanges()`. It plans the recorded selection
  again and compares, before it writes. It reads a file that `savePlan()` wrote
  earlier, and never writes one.

- `editConfiguration()` **includes** `planChanges()`. It plans the edited configuration, and
  applies only what the edit causes.

The membership package sits apart from both, and its three goals reach no
planning use case at all. It is argued in each specification, and summarized in
[`octoform members`](../../commands/members.md):
an invitation is addressed to a person who is emailed about it, and an
authoritative member list would remove somebody the first time a name was
mistyped.

The repository typing package writes without a plan too: `syncProperties()`
always, and `classifyRepositories()` with `--apply`. Both reach one custom property,
the one that records repository types.

The operations package acts once on something that is not a state, such as a workflow run. It
never belongs to a plan.

Every use case that writes to GitHub asks for a confirmation, which `--yes` replaces.
Removing something needs `--allow-destructive` too.

Note what is *not* in the membership package. Everything the organization holds — its
profile, its member policies, its custom properties, its rulesets, its teams
and its roles — is reached through `planChanges()` like any repository setting,
because a change that reaches every repository an account owns should never be
the one thing nobody saw a diff for.

## Non-interactive use

![UML use-case diagram of a workflow and an application with the eleven use cases that run without a prompt and the eight that need --yes](../../../_assets/diagrams/automation-use-cases.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/automation-use-cases.puml)

An automation workflow is not given its own set of goals, because it does not
have any. It reaches every use case an operator does, minus the ability to
answer a prompt. The ones that write need `--yes`, which replaces the confirmation, and
`--allow-destructive` when the job is meant to remove something.
`classifyRepositories()` needs it only with `--apply`.
The review that confirmation represented then has to exist somewhere else: a
reviewed workflow revision, a protected environment, and narrow repository access. See
[automation patterns](../delivery/automation-patterns.md).

## Embedding is a route, not a goal

An integrating application pursues the same goals through the exported
functions of the `@hector21/octoform` package. What changes is who answers for the parts
the command line provides:

- **Authentication, confirmation and exit handling** belong to the application.
  An exported `apply` accepts `yes`; everything around it is the caller's.
- **Saved plans** are available as building blocks: `buildPlanArtifact`,
  `readPlanArtifact` and `verifyPlanArtifact`. The complete `apply --plan` command
  is not exported. An application that applies a saved plan has to read GitHub
  again itself, as [UC-09](use-cases/apply-saved-plan.md) does.

## Tokens of a GitHub App

The token of a GitHub App, and the one GitHub Actions provides, act for an installation.
Octoform treats the bot account of the App as the actor, so every use case works with such
a token, within its permissions. The one exception is removing or converting an
organization owner, which needs a person.

## Where each goal is specified

Every use case above has a specification that details its conversation and the
states it can end on. Start from the
[specification catalog](use-cases/index.md), or from the
[operator context](operator-context.md) if you would rather navigate by what
you are holding.
