---
title: Organization Actions settings
description: Set the GitHub Actions rules, runner groups and variables of a whole organization with Octoform.
---

`organization.actions` sets how GitHub Actions works in the whole organization. The
[repository block](actions.md) sets it for one repository, within what the organization
allows.

> [!NOTE]
> **Available since 0.6.0**
>
> A personal account has no organization settings, so there the whole block is
> blocked. Use the repository block instead.

## `organization.actions`

**Shape:** optional object inside `organization`.

```yaml
organization:
  actions:
    enabled_repositories: all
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

Every key is optional. Octoform reads and changes only the keys you write.

## Which repositories run Actions

| Field | Value | Meaning |
| --- | --- | --- |
| `enabled_repositories` | `all`, `none`, `selected` | Where workflows may run |
| `repositories` | List | The selected repositories. Needs `enabled_repositories: selected` |
| `self_hosted_runners.enabled_repositories` | `all`, `none`, `selected` | Which repositories may have their own runners |
| `self_hosted_runners.repositories` | List | The selected repositories. Needs `self_hosted_runners.enabled_repositories: selected` |

Write repository names without their owner. Every list of repositories on this page is
**complete**: a repository that is not listed loses the access. A name that matches no
repository blocks the change, so a typing error never shortens a list.

A list finds a repository by the name it has now. If the same run renames a repository,
use the new name after the rename is applied.

## What may run

`allowed_actions`, `selected_actions`, `sha_pinning_required` and `workflow_permissions`
have the same values as [in a repository](actions.md#what-may-run).

`fork_pull_requests` and `retention_days` do too. Here `fork_pull_requests.private`
applies to all the private repositories of the organization.

## OpenID Connect subject

| Field | Value | Meaning |
| --- | --- | --- |
| `oidc_subject.claims` | Ordered list | Claims that make up the subject, for repositories that do not set their own |
| `oidc_subject.immutable` | Boolean | Identify repositories by numbers that survive a rename |
| `oidc_subject.properties` | List | Custom properties added to the token |

`properties` is complete. A property that an enterprise added stays, because an
organization cannot remove it. A property defined by the same policy is created first.

> [!WARNING]
> **Change the provider first**
>
> A new subject no longer matches the trust rules written for the old one. Workflows
> that sign in to a cloud provider fail until its rules accept the new subject.

## Runner groups

```yaml
organization:
  actions:
    runner_groups:
      Deployment:
        visibility: selected
        repositories: [example-service]
        allows_public_repositories: false
        workflows:
          - example-org/example-service/.github/workflows/deploy.yml@refs/heads/main
      Old group: { mode: absent }
```

| Field | Value | Meaning |
| --- | --- | --- |
| `visibility` | `all`, `private`, `selected` | Which repositories may use the group |
| `repositories` | List | The selected repositories. Needs `visibility: selected` |
| `allows_public_repositories` | Boolean | Let public repositories use it |
| `workflows` | List | The only workflows that may use it. An empty list lifts the restriction |
| `mode` | `present`, `absent` | `absent` removes the group |

Octoform leaves the groups you do not name alone. It does not rename a group, and it does
not add or remove runners. The default group and the ones inherited from an enterprise
cannot be removed.

Not every GitHub plan has custom runner groups. When GitHub refuses one for that reason,
the change is reported as blocked.

## Variables

```yaml
organization:
  actions:
    variables:
      REGION:
        value: eu-west-1
        visibility: selected
        repositories: [example-service]
      NODE_VERSION: { value: '24', visibility: all }
      OLD_NAME: { mode: absent }
```

| Field | Value | Meaning |
| --- | --- | --- |
| `value` | Text | The value. Quote numbers |
| `visibility` | `all`, `private`, `selected` | Which repositories receive it |
| `repositories` | List | The selected repositories. Needed with `visibility: selected` |
| `mode` | `present`, `absent` | `absent` removes the variable |

A new variable needs `value` and `visibility`. To change only the value of a variable that
exists, the short form is enough: `REGION: eu-west-1`.

> [!CAUTION]
> **Variables are not secrets**
>
> Plans, logs and saved plans show their values. Put a credential in a
> [secret](secrets.md) instead.

## Secrets

`organization.actions.secrets` holds the secrets of the organization, with the repositories
that may use each one. See
[secrets of an organization](secrets.md#secrets-of-an-organization).

> [!NOTE]
> **Available since 0.7.0**
>

## Risk

`retention_days` and changing only the value of a variable are ordinary changes. These are
destructive, and need the matching authorization to apply:

- removing a runner group, a variable or a secret
- lifting the workflow restriction of a runner group

Everything else is sensitive, because it decides what code runs and with which access.

## Settings fixed by an enterprise

An enterprise can fix some of these settings. GitHub says so only when it refuses the
change. Octoform then reports that change as blocked and continues with the others.

## Permissions

| To manage | Organization permission of the token |
| --- | --- |
| Everything except the next three | Administration |
| Runner groups | Self-hosted runners |
| Variables | Variables |
| Secrets | Secrets |

A classic token needs `admin:org`.
