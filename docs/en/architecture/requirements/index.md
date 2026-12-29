---
title: Requirements
description: What Octoform 1.x is asked to do, who asks for it, and where each requirement is described.
nav: Requirements overview
---

These pages say what Octoform does for the people and programs that use it,
separately from how it is built. Seventeen use cases describe the requests somebody
can make. The [supplementary specification](supplementary-specification.md) lists
the rules that hold in all of them.

The pages use the same names. A use case has one identifier, one
[specification](use-cases/index.md) and one place in the
[operator context](operator-context.md), so you can move from one page to another
by its name.

## What each page answers

| Page | Question it answers | Where |
| --- | --- | --- |
| Vision | Which problem Octoform solves, for whom, and what it leaves out | [Vision](vision.md) |
| Stakeholders | Whose concerns the requirements answer | [Stakeholders](stakeholders.md) |
| Glossary | What each term means, in one definition | [Glossary](glossary.md) |
| Actor catalog | Who or what interacts with Octoform, and with what authority | [Actors and use cases](actors-and-use-cases.md) |
| Actor and use-case diagrams | Which goals each actor can reach, and how goals include or extend one another | [Actors and use cases](actors-and-use-cases.md) |
| Operator context | What the operator holds at each point, and which use case moves them | [Operator context](operator-context.md) |
| Use-case specifications | The conversation inside one use case, turn by turn | [Specification catalog](use-cases/index.md) |
| Supplementary specification | The business rules and quality requirements that no single use case owns | [Supplementary specification](supplementary-specification.md) |
| System context | The structural boundary and the external systems around it | [System context](system-context.md) |
| Entity state models | The lifecycle of a change and of a configuration | [State models](../behavior/state-models.md) |

## Names and identifiers

A use case is named after the operation somebody asks for, such as
`planChanges()`. Its identifier, from `UC-01` to `UC-19`, never changes. The
names are not commands or functions: each specification gives the command.

## What has no use case of its own

| Topic | Where it is described |
| --- | --- |
| The exit class of a run | The [execution contract](../../commands/execution-contract.md) defines the classes, and each specification lists the ones it can end on |
| Running in a pipeline | A job makes the same requests as a person, without a prompt. See [automation patterns](../delivery/automation-patterns.md). |
| Using the library | An application makes the same requests through exported functions. See [actors and use cases](actors-and-use-cases.md#embedding-is-a-route-not-a-goal). |

## Reading order

1. [Vision](vision.md) for the problem and the boundaries.
2. [Actors and use cases](actors-and-use-cases.md) to see who wants what.
3. [Operator context](operator-context.md) to see how the goals connect.
4. A [specification](use-cases/index.md) for the conversation you care about.
5. [Supplementary specification](supplementary-specification.md) for the rules that
   hold in all of them.

Keep the [glossary](glossary.md) at hand: the other pages use its terms without
defining them again.

## Version and evidence

These requirements describe Octoform `1.0.0`. The
[traceability matrix](../verification/traceability-matrix.md) links each one to
its evidence and shows the ones that have none.
