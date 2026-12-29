---
title: Owner reconciliation
description: How Octoform brings an account itself into agreement with a policy, and how apply order is derived from a dependency graph rather than written down.
---

Everything else Octoform reconciles belongs to a repository. The account above
them is reconciled the same way — observe, compare, plan, confirm, apply — with
two differences that this page is about: the settings reach further, and the
resources refer to each other.

## Ordering as a property of the model

Repository work has an order, but the order is short and could be written down.
Owner work cannot be, because what has to happen first depends on what the
configuration says:

- A child team waits for a parent **only if this run is creating that parent**.
  A parent that already exists is nothing to wait for.
- Somebody joining a team waits for the team **only if the team is new**.
- A team granted an organization role waits for the team, for the same reason.
- A repository setting waits for the repository to be unarchived, but only if
  it was archived.

So a change carries its prerequisites, and the applier reads them.

![UML activity diagram: prerequisites of planned changes, attempts in dependency order, dependents of a failure blocked and one outcome per change](../../../_assets/diagrams/owner-dependency-graph.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/owner-dependency-graph.puml)

The graph does two things, and the second is the one that matters:

1. **It attempts a prerequisite first**, whatever order the file is written in.
2. **It blocks — rather than attempts — anything whose prerequisite failed.**

Without the second, a failed team creation would be followed by a request to
add somebody to a team that does not exist, which fails for a second time and
for a reason that has nothing to do with what actually went wrong. Blocked
work says what it was waiting for.

## The order the graph produces

![UML sequence diagram of apply order: organization settings, properties, Actions, teams and roles, organization rulesets, property values and repositories](../../../_assets/diagrams/owner-apply-order.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/owner-apply-order.puml)

| Step | Why here |
| --- | --- |
| Organization settings | First, so a lowered base permission is never briefly wider than the file asks for. One `PATCH` for every declared field. |
| Property definitions | Before the rulesets that select on them and the values that answer them. Each is read before it is written, because the endpoint replaces. |
| Teams, membership, roles | Ordered among themselves by the graph. |
| Organization Actions settings | After the property definitions, because the workflow token can carry a property. |
| Organization rulesets | Last of the owner-level work, because they reach furthest — including repositories no configuration names. |
| Shared property values | The same value for several repositories travels in one request, up to 30 at a time, so those repositories share its outcome. |
| Repositories | After every account change was attempted, several at a time. |

### Where the graph stops

These are all the prerequisites a change can have, when the same run plans both:

| Change | Waits for |
| --- | --- |
| A new child team | The creation of its parent |
| Somebody joining a new team | The creation of the team |
| A role granted to a new team | The creation of the team |
| Access of a team to a repository | The creation or the new name of the team |
| An organization ruleset that selects by property | The definition of the property |
| A property value, or a property in the workflow token | The definition of the property |
| A selection of actions or of repositories | The setting that allows a selection |
| A ruleset, a missing branch, or a seed file | The default-branch rename |
| Classic protection of a branch, or a seed file on it | The creation of the branch |
| A pattern, app, variable or secret of an environment | The creation of the environment |
| A secret of an environment | The protection of that environment, and the branch protection and rulesets of the repository when only protected branches can deploy |
| The Pages site of a repository | The creation of its branch |
| Removing a security configuration | The changes that put another one in its place |
| Any change in an archived repository | Unarchiving it |
| Making a repository public | Its rulesets, branch protection, access and environments |
| Its Pages site, and the settings GitHub takes only on a public repository | Making the repository public |
| Archiving a repository | Every other change in it |

If planning blocks one of those creations, what waits for it is blocked in the plan too.
Making a repository public is the exception: it waits only for the protections that the run
applies, because some of them exist only on public repositories. It does not wait for the variables
and secrets of its environments, which protect nothing.

One order is not guarded: an existing team that moves under a parent created in the same
run. GitHub can refuse the move, and it is then reported as failed. Plan again.

> [!NOTE]
> **Changed in 0.6.0**
>
> Before, rulesets, property values, team access, files and branch protection did not
> wait for what the same run created.

## Reading, and the shape of not knowing

The account is read once per run. Each part of it is independently readable or
not, and each failure blocks only what depended on it:

| Unreadable | Blocks |
| --- | --- |
| The settings | Every declared profile and member field |
| The property definitions | **Every** declared definition, not only the ones that look different |
| The teams | Every declared team, and every membership |
| One team's membership | That team's membership only |
| The roles | Every declared assignment |
| One role's holders | That role only |
| The organization rulesets | Every declared organization ruleset |

A team that is blocked, or that could not be read, has one line in the plan. The
membership declared for it is not planned, and has no line of its own.

The row about property definitions is the interesting one, and it is a consequence of the endpoint
rather than a choice. GitHub's property-definition write replaces the whole
definition. Writing one without the definition that currently stands is not an
uninformed change to one field; it is an uninformed change to all of them. So a
definition that could not be read is a definition that cannot be written.

## Refusals that GitHub would not make

Several things are refused here that the API would perform happily. Each is a
decision taken because performing it would leave nobody able to undo it, or
because the file is asking for two contradictory things:

| Refused | Because |
| --- | --- |
| An authoritative team membership or role naming nobody | It empties the team, or revokes the role from everybody. That is what a half-rendered template looks like. |
| An authoritative team membership that does not name the account the run is authenticated as | It can be the last change that account is able to make to the team. |
| An authoritative role that would be revoked from that account | It can be the permission needed to grant the role back. Add the account to `users`. |
| Taking somebody out of an authoritative team, demoting a maintainer there, or revoking an authoritative role from a person or a team, when the token exposes no login | Octoform cannot tell whether it would be removing itself. |
| Removing or lowering the `admin` access of a team, when the account of the run has `admin` only through it | The account could not put it back. |
| Deleting a team when the configuration declares a team with it as `parent` | GitHub deletes children with their parent, so the file is asking for both. |
| A team whose parents lead back to itself | Nothing could create it. |
| A secret team with a parent, or with children | GitHub does not keep that shape. |
| A role name that matches no existing role | There is no endpoint that creates one, so it is a name rather than a definition. |
| An organization ruleset selecting repositories by name *and* by property | GitHub's conditions take one repository form. |
| A property definition that an enterprise owns | It is not the organization's to change. |
| A `merge_queue` rule on an organization ruleset | It is not among the rules an organization ruleset can carry. |

Every one of them is a line in the plan with the reason attached, not an
exception thrown partway through an apply.

> [!NOTE]
> **This changed in 0.5.2**
>
> `0.5.1` ignored an authoritative team or role that named nobody, without a
> line in the plan, and revoked a role that listed only teams from the account
> of the run.

> [!WARNING]
> **Child teams that the file does not declare**
>
> GitHub deletes every child team with its parent. The plan refuses when the
> configuration declares one of them, and warns with the names of the others.

## The account the run uses

Several refusals protect the account behind the token from locking itself out:

| Case | When the account is known | When it is unknown |
| --- | --- | --- |
| Direct `admin` access to a repository | The account's own is not removed or lowered | Nobody's is |
| A team with `admin` on a repository is removed or lowered | Blocked when the account has `admin` only through that team, or when that cannot be read | Blocked |
| Authoritative team membership | Blocked unless a list names the account | Nobody is removed, and no maintainer is demoted |
| Its change from maintainer to member | Blocked, unless the account owns the organization | Nobody is demoted |
| Authoritative role that lists `users` | Blocked unless `users` names the account, whether or not it holds the role today | The role is revoked from no person and no team |
| Authoritative role that lists only `teams` | Blocked when the account holds the role directly today | The role is revoked from no person and no team |
| A role revoked from a team, or a team deleted | Blocked when the account has the role only through that team, unless it owns the organization | Blocked |
| `members remove` and `members convert` | Refused for the account | Refused for every organization owner |

The two member commands also refuse the only organization owner, whoever runs them.

With a [GitHub App](../../getting-started/authentication.md#tokens-of-a-github-app) the
account is a bot. It cannot be on a team or hold a role, so the refusals about teams and
roles do not apply, and no person is protected by them.

The plan does not warn when the account loses direct access that is lower than `admin`.
Look for that account in the plan before you confirm.

## Where the risk levels come from

Reach, not effort. A setting is `sensitive` when it decides something about
repositories beyond the ones the plan names:

- The base permission and the creation switches: every repository the
  organization owns, including ones no policy mentions.
- An organization ruleset: whatever its condition matched.
- An organization role, granted or revoked: the whole organization.
- A repository custom property value, set or cleared: which organization rulesets
  reach that repository.
- A security setting that is turned off.

These changes are `destructive`:

- a deleted team, and its children with it;
- a deleted property definition, and every value repositories held for it;
- somebody taken off a team, and therefore out of every repository it reached;
- a person or a team whose access to a repository is revoked with `none`;
- a deleted label, milestone, environment, runner group or variable;
- a private repository made public, because its history was readable from then on;
- an environment that stops asking for approval, or opens to any branch;
- a runner group whose workflow restriction is lifted.

Not every removal is on that list. Revoking an organization role and clearing a
property value are `sensitive`, so read both levels when you look for what a plan
takes away.

## Related

- [The organization block](../../configuration/organization.md)
- [Teams and membership](../../configuration/teams.md)
- [Plan and apply](plan-and-apply.md)
- [ADR-008: derive apply order from prerequisites](../decisions/adr-008-order-from-prerequisites.md)
- [Incidents and recovery](../../security/incidents-and-recovery.md)
