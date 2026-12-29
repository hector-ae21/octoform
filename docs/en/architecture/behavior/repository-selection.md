---
title: Repository selection
description: Understand owner-aware discovery, exclusions, CLI filters, type resolution, and observation scope.
---

Selection decides which repositories remain visible and which ones may proceed
to desired-state observation. It is separate from policy comparison.

![UML activity diagram of owner detection, personal discovery, exclusions, repository and type filters, archives, manage false and observation](../../../_assets/diagrams/repository-selection.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/repository-selection.puml)

## Discovery rules

- An organization owner uses organization repository discovery exposed to the
  credential.
- A personal owner matching the authenticated user can include private
  repositories visible through authenticated-user discovery.
- Another personal owner exposes only repositories GitHub makes public for
  that user.

Excluded names are removed first; names compare without regard to case. `--repo` and `--type` then narrow command
scope. Type resolution uses `repos.<name>.type` before organization custom
property evidence.

## What a selected repository can turn into

| Situation | Result |
| --- | --- |
| Archived, and the policy does not set `repo.archived: false` | Named as skipped. Its details are not read, because GitHub refuses writes to it. |
| Its type is recorded in a property that could not be read | Reported as not examined; the run ends on class `4` or worse |
| `manage: false` | Read, but nothing is planned |
| Anything else | Compared with the effective policy |

Archived and `manage: false` repositories stay visible to `audit`, which lists
them but reports no finding for an archived one.

For every repository it examines, Octoform reads the repository object and its
security settings. Rulesets, branch protection, environments, collaborators,
teams, labels, milestones, property values, branches and files are read only when
the effective policy names them.

A `--repo` name that no selected account has is a usage error, exit `2`. A
`--type` that is declared but matches nothing is not an error.
