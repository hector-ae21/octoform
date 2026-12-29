---
title: Organization security settings
description: Manage code security configurations, immutable releases and push protection patterns for a whole organization with Octoform.
---

`organization.security` sets how the whole organization uses GitHub's security features. The
[repository block](security-settings.md) sets them for one repository.

> [!NOTE]
> **Available since 0.7.0**
>
> A personal account has no organization settings, so there the whole block is blocked.

## Security configurations

A security configuration is a named set of security settings that GitHub applies to the
repositories attached to it.

```yaml
organization:
  security:
    configurations:
      - name: Baseline
        description: What every repository has
        settings:
          dependabot_alerts: enabled
          dependabot_security_updates: enabled
          private_vulnerability_reporting: enabled
        enforcement: enforced
        default_for: all
        repositories: [example-service, example-library]
      - name: Old baseline
        mode: absent
```

| Field | Value | Meaning |
| --- | --- | --- |
| `name` | Text | Which configuration it is. Case does not matter |
| `rename_from` | List | Former names. A configuration found under one of them is renamed |
| `description` | Text | What it is for |
| `settings` | Mapping | The settings it holds, described below |
| `enforcement` | `enforced`, `unenforced` | Whether the owner of a repository is prevented from changing them |
| `default_for` | `all`, `none`, `public`, `private_and_internal` | Which new repositories get it. `none` clears it |
| `repositories` | List | The repositories attached to it. The list is complete |
| `mode` | `present`, `absent` | `absent` removes it, and takes no other key but `name` |

Octoform changes only the keys you write, and leaves the configurations you do not name alone.
When it creates one, GitHub gives the settings you left out its own defaults.

### Settings

Each setting has GitHub's own name, and the value `enabled`, `disabled` or `not_set`.
`not_set` leaves what each repository has.

| Area | Settings |
| --- | --- |
| Dependencies | `dependency_graph`, `dependency_graph_autosubmit_action` |
| Dependabot | `dependabot_alerts`, `dependabot_security_updates`, `dependabot_reachability`, `dependabot_delegated_alert_dismissal` |
| Code scanning | `code_scanning_default_setup`, `code_scanning_delegated_alert_dismissal` |
| Secret scanning | `secret_scanning`, `secret_scanning_push_protection`, `secret_scanning_delegated_bypass`, `secret_scanning_validity_checks`, `secret_scanning_non_provider_patterns`, `secret_scanning_generic_secrets`, `secret_scanning_generic_secrets_push_protection`, `secret_scanning_delegated_alert_dismissal`, `secret_scanning_extended_metadata` |
| Reports | `private_vulnerability_reporting` |
| Paid products | `code_security`, `secret_protection`, `advanced_security` |

`advanced_security` takes `enabled`, `disabled`, `code_security` or `secret_protection`.

GitHub's dependency graph is switched on and off through a security configuration of the
organization, with `organization.security.configurations[].settings.dependency_graph`.

Three more hold options:

| Setting | Options |
| --- | --- |
| `dependency_graph_autosubmit_action_options` | `labeled_runners` |
| `code_scanning_options` | `allow_advanced` |
| `code_scanning_default_setup_options` | `runner_type`: `standard`, `labeled` or `not_set`, and `runner_label` |

GitHub offers `code_security` and `secret_protection` only to organizations that buy the two
products separately. In any other, a change to them is blocked.

GitHub also refuses some code scanning and secret scanning settings while `advanced_security` is
off, even with the value `not_set`. The change then fails with GitHub's explanation.

### Attached repositories

A repository has one configuration at most. Attaching it to another one replaces what it had, and
the plan warns about it with [`security-configuration.moves`](../reference/codes.md). The same
repository in two declared configurations is an error, and so are two defaults for the same kind
of repository.

A repository you take off the list is detached. It keeps the settings it had, but nothing
enforces them any more. The same happens to all of them when the configuration is removed.

GitHub attaches repositories in the background, and Octoform does not wait for it. When the
licenses for a paid product are missing, GitHub turns on only the free features.

### Configurations of GitHub and of the enterprise

A configuration that GitHub provides, such as `GitHub recommended`, can be made a default and have
repositories attached, but its settings cannot be changed and it cannot be removed. A configuration that the enterprise owns cannot
be changed at all.

## AI scans

```yaml
organization:
  security:
    ai_scan:
      pull_requests: true
      repository: true
```

> [!NOTE]
> **Available since 1.4.0**
>

| Field | What it allows |
| --- | --- |
| `pull_requests` | The AI scan of pull requests |
| `repository` | The AI scan of whole repositories |

Repositories inherit the setting. Turned off, they cannot enable the scan; turned on, each one can
still opt out. A run applies the organization before its repositories. Each repository sets its own
[AI scans](security-settings.md#ai-scans), the scheduled one included.

Where GitHub answers 403 or 404, a scan declared `true` is blocked with `unsupported.plan`, and one
declared `false` is accepted as it is.

## Immutable releases

```yaml
organization:
  security:
    immutable_releases:
      enforced_repositories: selected
      repositories: [example-service]
```

| Field | Value | Meaning |
| --- | --- | --- |
| `enforced_repositories` | `all`, `none`, `selected` | Where a published release can no longer change |
| `repositories` | List | The selected repositories. Needs `enforced_repositories: selected`. The list is complete |

A repository inside the policy cannot turn
[its own setting](security-settings.md#security) off.

## Patterns of push protection

```yaml
organization:
  security:
    push_protection_patterns:
      example_service_token: enabled
      example_noisy_token: disabled
```

Each key is the token type that GitHub gives to a secret pattern, and the value says whether push
protection blocks it: `enabled`, `disabled` or `not-set`, which returns to GitHub's default. A
pattern that the organization defined itself takes only the first two.

Octoform does not create patterns. A name that GitHub does not list blocks the change. If somebody
edits the patterns while a run is writing them, the change is blocked and the next run plans it
again.

Not every organization has this feature. Where GitHub does not offer it, the change is blocked.

## Risk

| Change | Risk |
| --- | --- |
| Turning a paid product on | `cost` |
| Removing a configuration | `destructive` |
| Everything else | `sensitive` |

Applying a `cost` change needs the same authorization as a destructive one.

## Permissions

The token needs Administration on the organization, and Metadata to read the repositories you
name. A classic token needs `admin:org`.
