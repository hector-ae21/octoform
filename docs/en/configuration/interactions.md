---
title: Pull request cap
description: Limit how many pull requests one person can have open in a repository or an organization with Octoform.
---

The cap limits how many pull requests one person can have open at a time.

> [!NOTE]
> **Available since 0.8.0**
>

> [!WARNING]
> **The organization settings were not tried on the real GitHub**
>
> Those of a repository were. The ones of an organization follow GitHub's documented API.

## `interactions.pull_request_cap`

**Shape:** optional mapping inside any policy layer.

```yaml
repos:
  example-library:
    interactions:
      pull_request_cap:
        enabled: true
        max_open: 5
        include_drafts: true
        bypass: [example-contributor]
```

| Field | Value | Meaning |
| --- | --- | --- |
| `enabled` | Boolean | Whether the cap applies |
| `max_open` | Whole number from 1 to 1000 | How many can be open at a time |
| `include_drafts` | Boolean | Whether drafts count |
| `bypass` | List of logins, at most 100 | People the cap does not apply to |

Only the keys you write are compared. `bypass` is complete: somebody on GitHub's list who is not in
yours is taken off it. An empty list takes everybody off.

You can set `max_open` while the cap is off. The plan warns that it limits nothing yet.

## `organization.interactions.pull_request_cap`

```yaml
organization:
  interactions:
    pull_request_cap:
      enabled: true
      max_open: 10
```

It takes `enabled`, `max_open` and `include_drafts`. The number is the total that one person can have
open across all the public repositories of the organization, the ones the configuration excludes too.
A personal account has none, and there the changes are blocked.

## Risk

A change that lets more in is `sensitive`: turning the cap off, raising `max_open`, leaving drafts
out of the count, or adding somebody to `bypass`. The rest are ordinary changes.

## Permissions

The token needs Administration (write), on the repository or the organization, also to plan. A
classic token needs `repo`, and `admin:org` for the organization. Where GitHub does not offer the
cap, the changes are blocked.

To limit who can take part in a public repository for some days, use
[`ops interactions`](../commands/ops.md#ops-interactions).
