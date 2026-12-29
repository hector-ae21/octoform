---
title: Security and trust
description: Understand Octoform's trust boundaries, credential model, automation controls, and recovery procedures.
nav: Security overview
---

Octoform has no authority of its own. It can observe and mutate only what the
supplied GitHub credential, owner role, repository selection, feature
availability, and API endpoint permit.

Use this section to choose the smallest useful credential, keep planning and
mutation in separate trust boundaries, and recover safely when an operation
does not complete.

<!-- cards -->

- **[Trust and data boundaries](trust-and-data.md)**

  <a id="trust-and-data-boundaries"></a>
  Review which inputs Octoform reads, which GitHub state it observes, and what
  operational information may appear in plans and logs.

  [Review the trust model](trust-and-data.md)

- **[Credentials and permissions](credentials-and-permissions.md)**

  <a id="credentials-and-permissions"></a>
  Choose between a personal access token and a GitHub App, then grant only the permission families required by the policy.

  [Select a credential](credentials-and-permissions.md)

- **[Secure automation](secure-automation.md)**

  <a id="secure-automation"></a>
  Separate pull-request planning from protected apply jobs, constrain
  concurrency, and prevent untrusted input from reaching write credentials.

  [Design a secure workflow](secure-automation.md)

- **[Incidents and recovery](incidents-and-recovery.md)**

  <a id="incidents-and-recovery"></a>
  Contain an exposed credential, assess partial mutation, produce a fresh plan,
  and report suspected vulnerabilities through a private channel.

  [Follow the recovery procedure](incidents-and-recovery.md)

<!-- /cards -->

## Core guarantees

| Boundary | Octoform `1.x` contract |
| --- | --- |
| Configuration | Desired state and local source paths; never credential values |
| Token input | `GITHUB_TOKEN`, then `GH_TOKEN`; never part of policy or plan |
| Secret input | Only variables named `OCTOFORM_SECRET_*` that the policy names; read by `apply`, never part of policy, plan or output, and encrypted before they are sent, except the secret of a webhook |
| `audit` | Read-only inventory and findings |
| `plan` | Read-only observation and deterministic comparison |
| `apply` | Displays its plan, confirms, then sends ordered mutations |
| `inspect` | Read-only, including `inspect members` |
| `members` | One person per invocation, stated and confirmed before it is sent |
| Unreadable state | Blocked instead of treated as absent or disabled, whichever transport failed to read it |
| Unsupported capability | Reported from owner, repository, token, and API evidence when available |
| Files | Create-if-missing; no overwrite or deletion |
| Request address | A name or path that would reach another address is refused, since `1.3.1` |
| Removal | Never implied by an omission. Every removable resource has a word that has to be written. |
| Lockout | Refused: removing the only organization owner, removing the account the run is authenticated as, lowering that account's own `admin` access, or taking it out of an authoritative [team](../configuration/teams.md#authoritative-and-its-two-guards) or [role](../configuration/roles.md#authoritative-and-its-two-guards). When that account is unknown, nobody's is taken. `0.5.1` did not cover a role that lists only teams |
| Empty authoritative list | Refused: a team or a role is never emptied because its lists name nobody. It is reported as blocked since `0.5.2` |

## Governing the account is not the same as governing its repositories

The difference is worth stating before granting it.

A [base permission](../configuration/organization.md#reach-and-why-eight-of-these-are-sensitive),
an [organization ruleset](../configuration/organization-rulesets.md) and an
[organization role](../configuration/roles.md) each reach every repository the
organization owns, including ones no configuration names. Each is reported as
`sensitive`.

Deleting a [team](../configuration/teams.md) takes its child teams with it, and
taking somebody off a team takes them out of every repository that team
reached. Both are `destructive`.

Nothing at this level is removed because a file stopped mentioning it. A team,
a property definition or a member is removed only where the configuration says
so, or through a command that names the person and asks.

> [!WARNING]
> **Keep security reports private**
>
> Do not open a public issue for a suspected vulnerability, privilege
> escalation, token exposure, or private repository disclosure. Use the
> project's [private vulnerability reporting](https://github.com/hector-ae21/octoform/security/advisories/new)
> channel.
