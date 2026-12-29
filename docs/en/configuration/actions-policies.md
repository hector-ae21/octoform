---
title: Actions policies
description: Say which events and which people may run a workflow, for a repository or for a whole organization.
---

> [!NOTE]
> **Available since 1.2.0**
>

An Actions policy decides whether GitHub runs a workflow, from the event that triggered it and from who caused it. GitHub calls
them workflow execution protection policies.

They are different from the [`actions` settings](actions.md), which say which actions a workflow can use and what its token can do.

## `actions_policies`

**Shape:** optional list, in any policy layer and under `organization`.

```yaml title="octoform.yml"
version: 1
owners:
  example-org:
    organization:
      actions_policies:
        - name: only-known-events
          enforcement: evaluate
          repositories:
            include: [~ALL]
          allowed_events: [push, pull_request, schedule]
    repos:
      example-service:
        actions_policies:
          - name: releases
            workflows: [.github/workflows/release.yml]
            allowed_events: [workflow_dispatch]
            allowed_actors:
              teams: [release-managers]
```

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | Required. Octoform matches policies by it |
| `enforcement` | `active`, `evaluate` or `disabled` | A new policy is `active` when this is left out |
| `workflows` | string array | Paths of the workflows it covers. Every workflow when it is left out |
| `exclude_workflows` | string array | Paths it does not cover |
| `allowed_events` | string array | Events that may start a covered workflow. An empty list allows none |
| `allowed_actors` | object | Who may start a covered workflow. An empty object allows nobody |
| `require_lockfile` | boolean | Whether a covered workflow needs its entries in [`actions.lock`][lockfile]. `false` removes the rule |
| `repositories` | object | Only under `organization`, and required there. [The same as in an organization ruleset](organization-rulesets.md#repositories) |

### `allowed_events`

The values of `allowed_events` are the names of these GitHub events: `branch_protection_rule`, `check_run`,
`check_suite`, `create`, `delete`, `deployment`, `deployment_status`, `discussion`, `discussion_comment`,
`fork`, `gollum`, `image_version`, `issue_comment`, `issues`, `label`, `merge_group`, `milestone`,
`page_build`, `project`, `project_card`, `project_column`, `public`, `pull_request`, `pull_request_review`,
`pull_request_review_comment`, `pull_request_target`, `push`, `registry_package`, `release`,
`repository_dispatch`, `schedule`, `status`, `watch`, `workflow_call`, `workflow_dispatch` and `workflow_run`.

### `allowed_actors`

| Field | Holds |
| --- | --- |
| `users` | Logins. A bot is written with its suffix, such as `dependabot[bot]` |
| `teams` | Team slugs. Only in an organization |
| `apps` | App slugs |
| `roles` | Numeric ids of repository roles |

A name that GitHub does not know blocks the policy. A team that the same configuration creates does not: the policy
waits for it.

## Try it before it blocks anything

A policy that is too narrow stops workflows, releases included. Start with `evaluate`: GitHub shows in
its Insights what the policy would have stopped, and stops nothing.

1. Declare the policy with `enforcement: evaluate`, and apply it.
2. Read the results in Insights after some days of normal work.
3. Change it to `active`.

GitHub's reference lists `evaluate` for GitHub Enterprise. If your account does not have it, try the policy as `active` on
one repository that is not important.

Every creation and change is [sensitive](../commands/plan.md), so the plan marks it for review.

## What is left alone

- A key that you leave out keeps its value on GitHub. The rules that Octoform does not know are kept too, and the plan names them.
- A policy that is not declared is not touched, and none is deleted. To retire one, declare it `disabled`, or
  delete it on GitHub.
- A repository never changes a policy that it inherits from its organization.

## Permissions

| Scope | Fine-grained permission |
| --- | --- |
| Repository | `Administration: write`, for reading too |
| Organization | `Administration: write` on the organization, for reading too |

With a classic token, `repo` and `admin:org`. Looking up a team also needs permission to read the members of the organization.

## Related pages

- [Repository Actions settings](actions.md)
- [Organization Actions settings](organization-actions.md)
- [Organization rulesets](organization-rulesets.md)

[lockfile]: https://docs.github.com/actions/concepts/security/workflow-dependency-lockfiles
