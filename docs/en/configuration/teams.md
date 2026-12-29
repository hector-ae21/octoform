---
title: Teams and membership
description: Declare an organization's teams, their nesting and who is on each one, with the two guards that stop an authoritative list from emptying a team.
---

```yaml title="octoform.yml"
owner: example-org

organization:
  teams:
    platform:
      name: Platform
      description: Owns the shared build and release tooling
      privacy: closed
    platform-on-call:
      name: Platform on-call
      parent: platform
      privacy: closed
      notifications: false
      membership:
        maintainers: [example-lead]
        members: [example-dev-a, example-dev-b]
```

**Shape:** a map under `organization.teams`, keyed by the slug GitHub addresses
each team by. Each value is a team object, or `null` to stop managing it.

A map rather than a list, because a team is referred to by its slug from
elsewhere — a child names its parent by it — and a list would make the
reference point at a position instead of at a name.

## The slug is the key

The key is the slug. `name` is what the team is called. GitHub makes the slug
from the name: `Platform Tools` becomes `platform-tools`. So a name has to lead
to the slug it is declared under. When it does not, the plan blocks the team and
says which key to use.

> [!NOTE]
> **Changed in 1.0.1**
>
> Such a team was created again, or renamed back, on every run.

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | Display name. Defaults to the slug it is declared under. |
| `description` | string | |
| `privacy` | `secret` or `closed` | `secret` is visible only to its own members and the owners; `closed` is visible to the whole organization. |
| `notifications` | boolean | Whether members are notified when the team is mentioned. |
| `parent` | slug | The team this one sits under. An empty string lifts it back to the top. |
| `membership` | object | [Who is on it](#membership). |
| `rename_from` | string array | Slugs this team may currently have. |
| `mode` | `present` or `absent` | Defaults to `present`. |

Declaring only the slug is enough to create a team: everything else has a
default, and the display name defaults to the slug rather than making a file
repeat it.

### `rename_from`

Without it, a renamed team reads as missing and creating it again would leave
two. It works the way it does for [labels and milestones](collections.md): the
list names the slugs the team may currently have.

```yaml
organization:
  teams:
    platform:
      name: Platform
      rename_from: [infra, infrastructure]
```

### Nesting

A child team names its parent by slug. Three shapes are refused while planning,
each with the reason:

- **A parent that is neither declared nor an existing team.** There is nowhere
  to put the child.
- **A parent declared `mode: absent`.** The child would have nowhere to sit.
- **Parents that lead back round to the team itself.** The plan names the cycle
  — `a under b under a` — rather than waiting for a team to be created before
  creating it.

Two privacy constraints come from GitHub and are checked the same way: a team
with a parent cannot be secret, and neither can a team that has children.

Slugs match in any case, and `rename_from` is safe to keep after the rename:
once a team answers to the declared slug, that is the one used.

### Creation order is derived, not written

A child whose parent this run is also creating waits for that parent. The wait
is recorded on the change itself, so two things follow:

- The parent is attempted first, whatever order the file happens to be in.
- A child whose parent's creation **failed** is blocked rather than sent to sit
  under a team that does not exist.

A team that already exists waits in the same way when it moves under a parent
that this run creates. A parent that already exists is nothing to wait for. See
[owner reconciliation](../architecture/behavior/owner-reconciliation.md) for
the graph this comes from.

## Membership

```yaml
membership:
  maintainers: [example-lead]
  members: [example-dev-a, example-dev-b]
  authoritative: false
```

| Field | Type | Meaning |
| --- | --- | --- |
| `maintainers` | string array | Logins who administer the team |
| `members` | string array | Logins who belong to it without administering it |
| `authoritative` | boolean | Remove anyone the lists do not name. Off unless asked for. |

A login in both lists is a contradiction in the file, and the plan says so
rather than picking whichever came last.

GitHub reports an organization owner as a maintainer of every team they are on. An owner
declared under `members` therefore plans no change.

Promoting somebody to `maintainer` is reported as `sensitive`. Adding an
ordinary member is `normal`.

Logins match in any case. In `0.5.0`, a member written `Example-Dev` who is
`example-dev` on GitHub was planned as one addition and one removal.

### Naming somebody who is not in the organization

Adding a person who is not a member of the organization sends them an
invitation to it, by email. Nothing in the plan line says that they are not a
member. Run [`inspect members`](../commands/members.md#inspect-members) first:
it lists the people the file names who are in no part of the organization.

### A pending invitation counts as somebody already asked

Team membership is read including invitations that have not been answered.
Without that, every run would see the same person missing and send the same
invitation again.

The plan shows the difference:

```text
    organization.membership.platform-on-call.example-dev-b: member (invited) -> maintainer
```

### `authoritative`, and its two guards

By default, membership is additive: nobody is removed for not appearing in a
file, for the reason absence means "not managed" everywhere else. Deleting a
line from a configuration file should not quietly take somebody's access away.

`authoritative: true` asks for the other behavior, with two guards:

- **The lists name nobody.** The membership is blocked and nobody is removed.
  An authoritative membership naming nobody would empty the team, which is what
  a half-rendered template looks like, and never what anyone means by leaving a
  section blank. Name who should be on the team, or remove `authoritative`.
- **The lists do not name the account the run is authenticated as.** Every
  change to that team's membership is blocked, whether or not the account is on
  the team today. Removing it can be the last change the account is able to
  make to the team. Add the account to one of the lists to apply the rest.

A blocked membership is listed under *not applied* with the reason, and the run
exits `4`:

```text
1 not applied:

  (example-org: the organization itself)
    organization.membership.platform-on-call: (unset) -> nobody  [skipped: an authoritative membership that names nobody would empty the team, which is not something a blank section should say]
```

> [!NOTE]
> **Changed in 0.5.2**
>
> `0.5.1` ignored an authoritative membership that named nobody. The plan had
> no line for it, and the run could exit `0`.

Demoting that account from maintainer to member is blocked as well.

The bot account of a [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app)
cannot be on a team, so these guards do not apply to it and the lists do not have to name it.

None of this comes from GitHub. These are decisions taken here, because GitHub
performs all of it happily.

### Removal is destructive

Taking somebody off a team takes them out of every repository that team
reached — the team was the reason they could reach any of them. Removal is
reported as `destructive`, and it withdraws a pending invitation as well as an
active membership.

## Deleting a team

```yaml
organization:
  teams:
    legacy-reviewers:
      mode: absent
```

GitHub deletes a parent's child teams along with it. So `mode: absent` on a
team whose children the configuration declares should exist is a file asking
for two contradictory things, and is refused rather than resolved — the plan
names the children that would go with it.

Child teams that the configuration does not declare go with it too. The plan warns and
names them:

```text
GitHub deletes its child teams with it: example-team-a, example-team-b
```

Deleting a team is `destructive` and is not recoverable: the team, its
children, and every repository grant they carried are gone. Recreating a team
with the same slug creates an empty team.

## What is not here

Teams grant repository access from the *repository* side, under
[`access.teams`](access.md). One grant, one place to read it: two places to
declare it would be two places for them to contradict each other.

Membership of the *organization* is separate again.
[It has its own commands](../commands/members.md) rather than a declaration.
Adding an outsider to a team invites them, but taking somebody off a team never
takes them out of the organization.

## Recovery

- A team's fields: declare the previous values. The update endpoint patches, so
  only what the file states is sent, and a field the file drops keeps whatever
  it had.
- A removed member: add them back to the list and run again. They are re-added,
  or re-invited if they had never accepted.
- A deleted team: not recoverable. See
  [incidents and recovery](../security/incidents-and-recovery.md).
