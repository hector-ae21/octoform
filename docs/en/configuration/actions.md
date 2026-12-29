---
title: Repository Actions settings
description: Decide which workflows run, what they may do, and how long their results are kept, with Octoform.
---

The `actions` block sets how GitHub Actions works in a repository. It does not
create, change or run workflows.

> [!NOTE]
> **Available since 0.6.0**
>

## `actions`

**Shape:** optional object inside any policy layer.

```yaml
defaults:
  actions:
    enabled: true
    allowed_actions: selected
    selected_actions:
      github_owned: true
      verified: false
      patterns: ['example-org/*']
    sha_pinning_required: true
    workflow_permissions:
      default: read
      can_approve_pull_requests: false
    fork_pull_requests:
      approval: all_external_contributors
    retention_days: 30
```

Every key is optional. Octoform reads and changes only the keys you write. GitHub
replaces some of these settings as a group; for those, Octoform sends back the stored
value of every key you left out.

Booleans and numbers must not be quoted. `retention_days: '30'` is refused when the
configuration loads.

## What may run

| Field | Value | Meaning |
| --- | --- | --- |
| `enabled` | Boolean | Whether workflows run at all |
| `allowed_actions` | `all`, `local_only`, `selected` | Which actions and reusable workflows a workflow may use |
| `selected_actions.github_owned` | Boolean | Allow actions published by GitHub |
| `selected_actions.verified` | Boolean | Allow actions of creators that GitHub has verified |
| `selected_actions.patterns` | List | Allow what matches, such as `example-org/*` |
| `sha_pinning_required` | Boolean | Require a full commit SHA for every action |

`selected_actions` needs `allowed_actions: selected` in the resolved policy. Without it
the configuration is refused.

`patterns` is complete when you write it: a stored pattern that is not listed is removed.
GitHub documents this list for public repositories only.

## What a workflow may do

| Field | Value | Meaning |
| --- | --- | --- |
| `workflow_permissions.default` | `read`, `write` | Permission that `GITHUB_TOKEN` starts with |
| `workflow_permissions.can_approve_pull_requests` | Boolean | Whether a workflow may create and approve pull requests |
| `access_level` | `none`, `user`, `organization` | Who may use the actions and workflows of a private repository |

## Pull requests from forks

| Field | Value | Meaning |
| --- | --- | --- |
| `fork_pull_requests.approval` | `first_time_contributors_new_to_github`, `first_time_contributors`, `all_external_contributors` | Whose pull requests need approval before their workflows run |
| `fork_pull_requests.private.run_workflows` | Boolean | Run workflows from forks of a private repository |
| `fork_pull_requests.private.send_write_tokens` | Boolean | Give those workflows a token that can write |
| `fork_pull_requests.private.send_secrets_and_variables` | Boolean | Give them secrets and variables |
| `fork_pull_requests.private.require_approval` | Boolean | Ask for approval before they run |

`access_level` and the `private` keys exist only for private and internal repositories. On
a public one they are blocked, and the plan says why. Put them in a type or a repository
entry instead of `defaults`.

## Retention and cache

| Field | Value | Meaning |
| --- | --- | --- |
| `retention_days` | Whole number | Days that artifacts and logs are kept |
| `cache.retention_days` | Whole number | Days that an unused cache entry is kept |
| `cache.size_gb` | Whole number | Size limit of the cache |

GitHub reports the longest retention a repository may have. A larger value is blocked.

## OpenID Connect subject

A cloud provider can trust a workflow by the subject of its OpenID Connect token.
`oidc_subject` chooses the claims that make up that subject.

```yaml
repos:
  example-service:
    actions:
      oidc_subject:
        use_default: false
        claims: [repo, context]
```

| Field | Value | Meaning |
| --- | --- | --- |
| `use_default` | Boolean | Use the subject GitHub defines |
| `claims` | Ordered list | Claims of a custom subject. Needs `use_default: false` |
| `immutable` | Boolean | Identify the repository by numbers that survive a rename |

> [!WARNING]
> **Change the provider first**
>
> A new subject no longer matches the trust rules written for the old one. Workflows
> that sign in to the provider fail until its rules accept the new subject.

## Variables

```yaml
repos:
  example-service:
    actions:
      variables:
        NODE_VERSION: '24'
        OLD_NAME: { mode: absent }
```

A variable is a text value, so quote numbers. Octoform leaves the variables you do not
name alone, and removes one only with `mode: absent`. GitHub ignores case in names, and
so does Octoform.

> [!CAUTION]
> **Variables are not secrets**
>
> Plans, logs and saved plans show their values. Put a credential in a
> [secret](secrets.md) instead.

## Secrets

```yaml
repos:
  example-service:
    actions:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
```

The configuration names the environment variable that holds the value. [Secrets](secrets.md)
explains how to set, rotate and remove one.

> [!NOTE]
> **Available since 0.7.0**
>

## Risk

`retention_days`, `cache` and adding or changing a variable are ordinary changes. The rest
is sensitive, because it decides what code runs and with which access. Removing a variable
or a secret is destructive.

## Settings fixed by the organization

An organization or an enterprise can fix some of these settings for its repositories. GitHub
says so only when it refuses the change. Octoform then reports that change as blocked, not
as failed, and continues with the others.

To allow a setting to be managed here, change it in the
[organization's Actions settings](organization-actions.md).
