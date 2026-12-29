---
title: "ADR-010: Offer no rollback command"
description: Why Octoform has no command that undoes an apply, and what to do instead.
nav: ADR-010 No rollback command
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), first in `0.5.0`, 2026-08-16 |
| Decision date | Not recorded |
| Documented in | README |

## Context

After a mistaken apply, a command that restores the previous state looks
attractive. GitHub does not keep the previous value of most settings, and some
removals cannot be reversed: deleting a team deletes its children, and deleting a
property definition deletes the values repositories held.

## Decision

There is no rollback command. The README calls one "a lie": Octoform could only
restore what it happened to read a moment earlier. The way back is to correct the
file and apply again.

## Consequences

- Recovery uses the same reviewed path as any other change.
- The configuration history in version control is the record of earlier
  intentions. Values that were never managed are not in it.
- Deletions of teams, property definitions, labels and milestones, and the loss of
  a team membership or of access to a repository, are marked `destructive` in the
  plan. Revoking an organization role and clearing a property value are not: they
  are `sensitive`.
- A saved plan or a stored report is useful after an incident, because it holds
  the values from before.

## Evidence

- [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md)
- [`collection-boundaries.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/collection-boundaries.test.ts): "a change that removes something is always destructive, whatever the family", for the collections of a repository
- [`teams.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/teams.test.ts): "deleting a team is destructive, because its children go with it"
- [`src/core/organization.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/organization.ts), for the revocation of a role
- [Incidents and recovery](../../security/incidents-and-recovery.md)
