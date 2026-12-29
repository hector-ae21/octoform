---
title: "ADR-007: Keep organization membership outside the plan"
description: Why inviting, removing and converting organization members are Octoform commands and not configuration.
nav: ADR-007 Membership outside the plan
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.0`, 2026-08-16 |
| Decision date | Not recorded |
| Documented in | README, changelog and source comments |

## Context

Teams, roles and settings are states that a file can describe. Belonging to an
organization is different: an invitation is addressed to a person, who receives
an email about it. A file that listed members as the complete truth would remove
somebody the first time a name was mistyped.

## Decision

`members invite`, `members remove` and `members convert` take one login of one account, say what
they are about to do, ask unless `--yes` is given, and do it once. They produce no change and belong to no
plan. Since `0.8.0`, removing and converting are confirmed with the login of the account, and `--yes`
needs `--allow-destructive` beside it. Removing or converting the only owner, or the account that runs the
command, is refused. `inspect members` reports who is in the organization and whom
the configuration names without them being there.

## Consequences

- Nothing written in a configuration file can invite somebody directly to the
  organization or remove somebody from it.
- A person still has to choose the login, but not to be present: `--yes` replaces
  the question, so a scheduled job can run these commands.
- Bringing many people in is one command each.
- A plan can still have an effect on people. Adding somebody to a team or giving
  them access to a repository can make GitHub send an invitation, and an
  authoritative team removes whoever it does not name from that team.
- [ADR-013](adr-013-operations-outside-the-plan.md) extends the same reasoning to every other
  action that happens once.

## Evidence

- [`members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/members.test.ts): "the only owner cannot be removed, since nobody could administer what is left"; "the account the run is authenticated as cannot remove itself"
- [`name-identity.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/name-identity.test.ts): "members remove refuses an owner when the actor is unknown"
- [`src/operations/members.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/members.ts)
