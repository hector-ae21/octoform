---
title: Organization roles
description: Grant and revoke organization roles for users and teams, and understand why Octoform assigns roles rather than defining them.
---

```yaml title="octoform.yml"
owner: example-org

organization:
  roles:
    Security manager:
      teams: [security]
    All-repository read:
      users: [example-auditor, example-lead]
      authoritative: true
```

**Shape:** a map under `organization.roles`, keyed by the role's name as GitHub
spells it. Each value states who holds it, or `null` to stop managing it.

| Field | Type | Meaning |
| --- | --- | --- |
| `users` | string array | Logins that hold the role directly |
| `teams` | string array | Team slugs whose members hold it |
| `authoritative` | boolean | Revoke the role from anyone the lists do not name. Off unless asked for. |

## Assignment only, and that is the API's limit

GitHub's description lists organization roles and grants or revokes them to
users and teams. It has **no endpoint that creates one**, and none at all for
custom repository roles.

So a role name here is a role that already exists. Naming one that does not is
refused as a name rather than treated as a request to define it:

```text
1 not applied:

  (example-org: the organization itself)
    organization.roles.Release manager.users.example-lead: (unset) -> Release manager  [skipped: no organization role called "Release manager", and there is no endpoint that creates one, so this is a name rather than a definition]
```

Custom repository roles are not modeled at all, for the same reason.

## Why these are names and ruleset roles are numbers

The organization role listing maps a name to the id the assignment endpoints
take, so a file can say `Security manager` and Octoform can still send a
number.

A ruleset's [repository roles](ruleset-rules.md#why-roles-are-numbers) have no
such listing, which is why those stay numeric ids. The difference is not a
style choice; it is which lookups GitHub offers.

## Both directions are sensitive

An organization role carries permissions across the whole organization, so
granting one reaches every repository it owns — the same argument that makes
[`base_permission`](organization.md#reach-and-why-eight-of-these-are-sensitive)
sensitive. Revoking one takes that reach away.

Every grant and every revocation is reported as `sensitive`, whichever role it
is.

## `authoritative`, and its two guards

Additive by default, so nobody loses a role for not being written down. The
guards are the ones [team membership](teams.md#authoritative-and-its-two-guards)
already needed, for the same reasons:

- **The lists name nobody.** The role is blocked and nobody loses it. Revoking
  it from everyone is what a half-rendered template looks like. Name who should
  hold the role, or remove `authoritative`.
- **The role would be revoked from the account the run is authenticated as.**
  Every change to that role is blocked, because the role may be the permission
  the account needs to grant it back. Add the account to `users` to apply the
  rest.

What the second guard looks at depends on the lists:

| The role lists | It is blocked when |
| --- | --- |
| `users`, with or without `teams` | `users` does not name the account, whether or not it holds the role today |
| Only `teams` | The account holds the role directly today |

In the example at the top, the run has to be authenticated as `example-auditor`
or `example-lead`.

A blocked role is listed under *not applied* with the reason, and the run exits
`4`:

```text
1 not applied:

  (example-org: the organization itself)
    organization.roles.Security manager: (unset) -> nobody  [skipped: an authoritative role that names nobody would revoke it from everyone, which is not something a blank section should say]
```

A team can also be the only reason the account holds a role. Revoking the role from that
team, or deleting the team, is blocked too, unless the account owns the organization or
another team that stays gives it the role.

The bot account of a [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app)
cannot hold an organization role, so these guards do not apply to it and the lists do not
have to name it.

> [!NOTE]
> **Changed in 0.6.0**
>
> The guard used to look at accounts only, and a team could take the role away from the
> account the run used.

## Held directly, or through a team

GitHub lists a person who holds a role through a team beside the ones who hold it
directly. Octoform compares `users` with the direct holders only:

- A person listed in `users` who holds the role through a team is granted it directly.
- A person who holds it only through a team is not revoked by an authoritative role. What
  decides is whether the team is listed in `teams`.

> [!WARNING]
> **Fixed in 0.5.2**
>
> `0.5.1` revoked a role that listed only `teams` from the account the run
> was authenticated as. It ignored a role that named nobody, with no line in
> the plan. With the account unknown, it still planned revocations from
> teams.

## Teams the same run is creating

A team granted a role that this run is also creating waits for the team, the
same way a [membership](teams.md#creation-order-is-derived-not-written) does.
If the team's creation failed, the grant is blocked rather than attempted
against a team that does not exist.

## Observation and blocking

- Roles that could not be read block every declared assignment, rather than
  granting a role whose current holders are unknown.
- A role whose holders could not be read blocks that role only.
- A personal account has no organization roles, and a declaration under one is a
  blocked change.

## Recovery

Declare the previous holders and run again. A revoked role is re-granted by
naming the holder; nothing about the role's own definition was ever Octoform's
to change, so nothing about it can have been lost.
