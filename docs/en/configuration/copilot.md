---
title: Copilot code review
description: Set how Copilot reviews the pull requests of a repository or an organization with Octoform.
---

These settings decide how Copilot reviews pull requests. They do not turn the review on: that is
done on GitHub, or with a [ruleset](ruleset-rules.md).

> [!NOTE]
> **Available since 0.8.0**
>

> [!WARNING]
> **The organization settings were not tried on the real GitHub**
>
> Those of a repository were. The ones of an organization follow GitHub's documented API.

## `copilot.code_review`

**Shape:** optional mapping inside any policy layer.

```yaml
defaults:
  copilot:
    code_review:
      effort: inherit
      severity_filter: low
      custom_instructions: true
      mcp: false
      cross_repo_context: false
```

| Field | Value | Meaning |
| --- | --- | --- |
| `effort` | An effort that GitHub offers, or `inherit` | How thorough the review is. `inherit` takes the one of the organization |
| `severity_filter` | `no_filter`, `low`, `low_and_medium` | Which comments are held back |
| `custom_instructions` | Boolean | Whether the review follows the instructions in the repository |
| `mcp` | Boolean | Whether it can use MCP servers |
| `cross_repo_context` | Boolean | Whether it can read other repositories for context |

GitHub decides which efforts each repository has. An effort it does not offer is blocked, and the
reason lists the ones you can use.

## `organization.copilot.code_review`

```yaml
organization:
  copilot:
    code_review:
      default_effort: inherit
      runner:
        type: labeled
        labels: [linux-x64]
        group: reviews
        allow_repository_customization: false
```

| Field | Value | Meaning |
| --- | --- | --- |
| `default_effort` | An effort that GitHub offers, or `inherit` | The effort of the repositories that inherit it |
| `runner.type` | `standard`, `labeled` | Which machine runs the review |
| `runner.labels` | List | Labels of a `labeled` runner. The list is complete |
| `runner.group` | Text | Runner group of a `labeled` runner |
| `runner.allow_repository_customization` | Boolean | Whether a repository can choose its own runner |

A `labeled` runner needs `labels` or `group`. GitHub writes the runner as a whole, so Octoform
sends the parts you do not declare as they are. The plan warns when the organization was
inheriting its runner from the Copilot coding agent, because it stops doing so.

If the enterprise manages the effort, the change is blocked.

## Risk

Turning on `mcp` or `cross_repo_context` is `sensitive`, because the review reaches further. So is
any change of the runner. The rest are ordinary changes.

## Permissions

| To manage | Permission of the token |
| --- | --- |
| A repository | Administration, on the repository |
| An organization | Only a classic token, with `admin:org` |

GitHub does not accept a GitHub App or a fine-grained token for the settings of an organization.
With one of them the changes are blocked, and the reason says so. A personal account has no
organization settings.
