---
title: Octoform Action
description: Show the plan of a policy in the pull request that changes it, with the official GitHub Action.
---

> [!NOTE]
> **Available since 1.3.0**
>
> The Action runs Octoform `1.0.0` or newer. Its first version arrived with `1.3.0`.

[`hector-ae21/octoform-action`](https://github.com/hector-ae21/octoform-action) runs one read-only command. It writes the
result in the job summary and, in a pull request, in one comment that it keeps up to date.

It never applies changes. To do that, [apply an approved plan](reviewed-apply.md).

| `command` | What it runs | Needs a token |
| --- | --- | --- |
| `plan` | [`octoform plan`](../commands/plan.md). The default | Yes |
| `audit` | [`octoform audit`](../commands/audit.md) | Yes |
| `validate` | [`octoform config validate`](../commands/config.md#config-validate) | No |

## Check a policy in a pull request

```yaml title=".github/workflows/policy.yml"
name: Policy

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: hector-ae21/octoform-action@v1
        with:
          command: validate
```

`pull-requests: write` is only for the comment. Without it, set `comment: false`.

## Show the plan

`plan` reads the accounts of the policy, so it needs a token that can read them. Use a short-lived token of
[your GitHub App](github-app.md):

```yaml
      - uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        id: app
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
      - uses: hector-ae21/octoform-action@v1
        with:
          token: ${{ steps.app.outputs.token }}
```

> [!WARNING]
> **Who can change the policy can use this token**
>
> The job works with files from the pull request. Give the token read access only, skip pull requests from
> forks, and do not use `pull_request_target`. The comment shows names and settings of private repositories to
> anyone who can read the pull request.

## Decide when the job fails

`fail-on` says which results fail the job:

| Result | `error` (default) | `blocked` | `changes` |
| --- | --- | --- | --- |
| Nothing to do | Passes | Passes | Passes |
| Pending changes or findings | Passes | Passes | Fails |
| Something blocked, or that could not be read | Passes | Fails | Fails |
| A wrong configuration, a refused token, or a failure | Fails | Fails | Fails |

## Choose the versions

- `@v1` follows the fixes of the Action. Pin a commit if you need a reference that never moves.
- Each version of the Action has a default version of Octoform. Set `version` to an exact one to choose it. Action `1.2.0` runs Octoform `1.4.0` by default, and `1.1.2` runs `1.3.1`. Versions `1.1.0` and `1.1.1` run `1.3.0`, which lacks its security fix.

Before it runs, the Action checks the registry signature and the provenance of the package.

The [README of the Action](https://github.com/hector-ae21/octoform-action#readme) lists every input and output.

## The Action or your own workflow

| You want | Use |
| --- | --- |
| See the plan in the pull request | The Action |
| Keep an issue open while something differs | [Report drift](drift-report.md) |
| Compare the resolved policy before and after a change, without a token | [Validate a policy](validate-policy.md) |
| Write to GitHub | [Apply an approved plan](reviewed-apply.md) |
