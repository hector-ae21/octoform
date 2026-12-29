---
title: Dependabot access
description: Give Dependabot the secrets and the repositories it needs for its updates, with Octoform.
---

Dependabot does not see the Actions secrets. It has its own, and in an organization it also
needs permission to read private repositories that others depend on.

> [!NOTE]
> **Available since 0.7.0**
>

To turn alerts and security updates on, use the
[security settings](security-settings.md). What Dependabot updates, and when, is in the
`.github/dependabot.yml` of each repository.

## `dependabot`

**Shape:** optional object inside any policy layer.

```yaml
repos:
  example-service:
    dependabot:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
```

The entries have the form that every [secret](secrets.md) has.

## `organization.dependabot`

**Shape:** optional object inside `organization`.

```yaml
organization:
  dependabot:
    default_level: public
    repositories: [example-library]
    secrets:
      REGISTRY_TOKEN:
        from_env: OCTOFORM_SECRET_REGISTRY
        visibility: private
```

| Field | Value | Meaning |
| --- | --- | --- |
| `default_level` | `public`, `internal` | Which repositories Dependabot may read without being listed |
| `repositories` | List | The other private or internal repositories it may read |
| `secrets` | Mapping | [Secrets of the organization](secrets.md#secrets-of-an-organization) for Dependabot |

`repositories` is complete: a repository that is not listed loses the access, and an update
that needs it can fail. A name that matches no repository blocks the change, and so does a public
repository: Dependabot can already read it, and GitHub does not keep it in the list. Leave the key
out to keep the stored list.

GitHub offers no way to clear `default_level` once it is set. You can only change it to the
other value.

A personal account has no organization settings, so there the whole block is blocked.

## Risk

Changing the access or setting a secret is `sensitive`. Removing a secret is `destructive`.

## Permissions

| To manage | Permission of the token |
| --- | --- |
| `dependabot.secrets` | Dependabot secrets, on the repository |
| `organization.dependabot.secrets` | Dependabot secrets, on the organization |
| `default_level`, `repositories` | Administration, on the organization |

A classic token needs `repo` for a repository and `admin:org` for the organization.
