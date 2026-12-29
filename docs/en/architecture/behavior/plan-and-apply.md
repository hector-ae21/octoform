---
title: Plan and apply sequence
description: Sequence Octoform configuration, discovery, observation, planning, confirmation, mutation, and reporting.
nav: Plan and apply
---

The sequence view follows one `apply` invocation. It shows that the command
calls the shared planning implementation once and retains its result for
confirmation and execution. Several accounts repeat it, one at a time.

![UML sequence diagram of apply across the CLI, the commands, the resource engine and GitHub, from loading the configuration to one outcome per change](../../../_assets/diagrams/plan-apply-sequence.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/plan-apply-sequence.puml)

## Consistency boundary

The displayed plan and attempted changes share one in-memory `Change[]`.
Blocked entries are retained for reporting and filtered before the applier.
Declining confirmation terminates the invocation without writes.

`octoform plan` followed by a separate `octoform apply` means two observations
and two plans, which is the right shape interactively and the wrong one across
a job boundary. To close that gap, `plan --out` writes the reviewed plan and
`apply --plan` performs exactly it, or refuses.

## Saved plan verification

Every claim a saved plan makes is re-checked before anything is touched, and
each failure is a distinct named reason rather than a single generic "stale
plan" — the operator needs to know which check failed to decide whether to
re-plan or investigate.

![UML activity diagram that checks a saved plan, its version, expiry, actor, accounts and digests, and reads GitHub again before applying it](../../../_assets/diagrams/saved-plan-verification.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/saved-plan-verification.puml)

There are two groups of checks:

1. **What the file claims.** The shape of the file is checked before anything
   else. Octoform then resolves the actor and each account's identity, and checks
   the schema version, the Octoform version, the expiry, the actor, the
   identities and the two configuration digests.
2. **What GitHub holds.** After the confirmation, every account with recorded
   changes is read and planned again. If one recorded change would no longer be
   sent unchanged, nothing is written for any account.

[UC-09](../requirements/use-cases/apply-saved-plan.md) lists each check with the
reason it reports.

Each check detects one thing:

| Check | What it detects |
| --- | --- |
| The two digests | A changed configuration, and nothing else |
| The recorded login | A token of another account |
| The recorded numeric identities | A login that now belongs to another account |
| The second reading | A change on GitHub |

An account whose login no longer exists ends the run before the checks, with exit
`5`, because there is no identity to compare.

The artifact's trust boundary is the filesystem's. No check stops an attacker who
can rewrite files in the workspace. The artifact is neither signed nor encrypted,
and does not claim to be.

## Order of the writes

Within one account, the changes to the account itself are sent first, then the
property values that several repositories share, then the repositories, several at
a time. A repository keeps this order:

1. Unarchive, when the policy asks for it.
2. The settings that share one request, including a rename and private visibility. Later requests use the
   new name.
3. The settings changed through GraphQL, topics, and the security switches.
4. The default-branch rename, then missing branches.
5. Access, labels, milestones, property values, and environments.
6. Classic branch protection, rulesets, and seed files.
7. Public visibility, when the policy asks for it and what protects the repository did not fail.
8. Archive, when the policy asks for it and nothing before it failed.

[Owner reconciliation](owner-reconciliation.md) describes the account stage.

## Failure boundary

Every accepted change ends with exactly one outcome: applied, failed, or blocked
because a prerequisite failed. A change that nothing reported on counts as
failed. One group failure does not stop unrelated groups, and no distributed transaction rolls successful
groups back. A fresh plan is the source of truth after partial failure.

Use the [plan and apply guide](../../guides/plan-and-apply.md) for the operator
procedure and [command reference](../../commands/apply.md) for exact exit behavior.
