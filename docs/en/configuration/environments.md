---
title: Environments
description: Create, protect and remove GitHub deployment environments with Octoform.
---

An environment controls which deployments may happen and who approves them. Octoform
creates environments, sets their protection, and removes them when you ask.

<a id="environments_1"></a>
## `environments`

**Shape:** optional list inside any policy layer.

```yaml
environments:
  - name: production
    reviewers: [release-maintainer]
    team_reviewers: [platform]
    prevent_self_review: true
    wait_minutes: 10
    deploy_from: protected_branches
```

| Field | Meaning |
| --- | --- |
| `name` | Name of the environment. Required. GitHub ignores case, and so does Octoform |
| `reviewers` | Users who may approve a deployment |
| `team_reviewers` | Teams that may approve, by slug. Organizations only |
| `prevent_self_review` | Stop the person who started a deployment from approving it. GitHub keeps it only when there are reviewers |
| `wait_minutes` | Minutes to wait before a deployment continues, from 0 to 43200 |
| `deploy_from` | Branches and tags that may deploy |
| `protection_apps` | GitHub Apps that must allow a deployment, by slug |
| `variables` | Variables of the environment |
| `secrets` | Secrets of the environment. Since `0.7.0` |
| `mode` | `absent` removes the environment |

Only `name` is required. Octoform leaves an environment you do not declare alone.

> [!NOTE]
> **Available since 0.6.0**
>
> `0.5` managed only `name` and `reviewers`.

## Reviewers

One approval is enough, whoever gives it. An environment holds at most six reviewers,
counting users and teams together.

- Leave `reviewers` out to keep the stored users, and `team_reviewers` out to keep the
  stored teams.
- Write `reviewers: []` to remove every user. The plan marks it as destructive when the
  environment had some.
- A login or a team that does not exist blocks the change of that environment.

> [!WARNING]
> **Changed in 0.6.0**
>
> In `0.5`, an environment declared without `reviewers` planned the removal of its
> reviewers. Now it keeps them. If you left the key out to remove them, write
> `reviewers: []`.

## Branches and tags that may deploy

`deploy_from` takes one of three forms:

<!-- tabs -->

#### Any branch

```yaml
deploy_from: any
```

#### Protected branches

```yaml
deploy_from: protected_branches
```

#### Selected names

```yaml
deploy_from:
  branches: [main, 'release/*']
  tags: ['v*']
```

<!-- /tabs -->

The lists are complete. A stored pattern that is not listed is removed, and a list you leave
out counts as empty. Changing from either of the other two forms to
`any` is destructive.

## Protection apps

```yaml
environments:
  - name: production
    protection_apps: [example-gate]
```

The App has to be installed on the repository and offer deployment protection. An App that
GitHub does not offer for the environment is blocked. The list is complete when you write
it.

## Variables

```yaml
environments:
  - name: production
    variables:
      REGION: eu-west-1
      OLD_NAME: { mode: absent }
```

They follow the same rules as the [variables of a repository](actions.md#variables). Plans show
their values, so they are not a place for credentials.

## Secrets

```yaml
environments:
  - name: production
    secrets:
      DEPLOY_KEY: { from_env: OCTOFORM_SECRET_DEPLOY }
```

A secret is sent only after the protection of the environment is in place. See
[secrets of an environment](secrets.md#secrets-of-an-environment).

> [!NOTE]
> **Available since 0.7.0**
>

## Remove an environment

```yaml
environments:
  - name: preview
    mode: absent
```

GitHub deletes the secrets and variables of the environment with it, and nothing can bring
them back. The change is destructive and the plan says what is lost.

Deleting the entry from the file does not remove the environment. Octoform stops managing it.

## What an update keeps

GitHub replaces the protection of an environment as a whole. Octoform reads it first and sends
back every setting you did not write. If it cannot read it, the change is blocked.

The option that lets administrators bypass the protection is not managed. GitHub does not
offer it in the operation Octoform uses.

> [!NOTE]
> **Private repositories**
>
> GitHub offers some protection rules on private repositories only with certain plans. When
> it refuses one, the run reports the change and its reason.

## Order of the changes

Octoform creates or updates the environment first. Its branches, Apps, variables and secrets
follow, and wait for it: if the environment is blocked or fails, they are not attempted. A secret
also waits for the branches and the Apps.
