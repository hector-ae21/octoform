---
title: Apply an approved plan
description: Plan with a read-only token, wait for a person to approve, and apply exactly the approved plan.
---

This workflow separates the plan from the change. The first job reads GitHub and
saves the plan. The second job waits until somebody approves it, and applies that
plan and nothing else.

```yaml title=".github/workflows/reviewed-apply.yml" file="_examples/workflows/reviewed-apply.yml"
name: Apply policy

on:
  workflow_dispatch:
    inputs:
      allow_destructive:
        description: Also apply destructive changes
        type: boolean
        default: false

permissions:
  contents: read

concurrency:
  group: governance-apply
  cancel-in-progress: false

env:
  OCTOFORM: '@hector21/octoform@1.6.1'

jobs:
  plan:
    if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)
    runs-on: ubuntu-latest
    timeout-minutes: 15
    outputs:
      pending: ${{ steps.plan.outputs.pending }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'

      - name: Create a read-only token
        id: app
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
          permission-metadata: read
          permission-contents: read
          permission-administration: read

      - name: Save the plan
        id: plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
        run: |
          status=0
          npx --yes "$OCTOFORM" plan --config octoform.yml --out plan.json --expires-in 120 > plan.txt || status=$?
          {
            echo '~~~~text'
            head --bytes=900000 plan.txt
            echo
            echo '~~~~'
          } >> "$GITHUB_STEP_SUMMARY"
          case "$status" in
            0) echo 'pending=false' >> "$GITHUB_OUTPUT" ;;
            1 | 4) echo 'pending=true' >> "$GITHUB_OUTPUT" ;;
            *) exit "$status" ;;
          esac

      - name: Hand the plan over
        if: steps.plan.outputs.pending == 'true'
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: governance-plan
          path: plan.json
          retention-days: 1
          if-no-files-found: error

  apply:
    needs: plan
    if: needs.plan.outputs.pending == 'true'
    environment: governance
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: governance-plan

      - name: Create a token that can write
        id: app
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
          permission-metadata: read
          permission-contents: read
          permission-administration: write

      - name: Apply the approved plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
          DESTRUCTIVE: ${{ inputs.allow_destructive && '--allow-destructive' || '' }}
        run: npx --yes "$OCTOFORM" apply --plan plan.json --config octoform.yml --yes $DESTRUCTIVE
```

## Before you use it

1. [Set up the GitHub App](github-app.md).
2. Create the environment `governance` in the policy repository. Add the people who
   may approve as required reviewers, prevent self-review, and allow only the default
   branch to deploy.
3. Give each token step the permissions your policy needs: read in the first job,
   write in the second.

> [!NOTE]
> **Required reviewers and private repositories**
>
> GitHub offers required reviewers on private repositories only with some plans.
> Check that the environment asks for approval before you rely on it. Without that
> step, the second job starts at once.

## What the approver sees

The summary of the first job contains the plan. After reading it, the approver opens
**Review deployments** and approves or rejects the job `apply`.

Destructive changes need one more decision. They are applied only when the person who
starts the workflow selects `allow_destructive`. Otherwise a plan that contains one is
refused as a whole, with status `4`.

## Why the plan can be trusted

`apply --plan` checks the file before the first write. It refuses the plan when:

- it was made with another configuration than `octoform.yml`, which `--config` pins;
- the policy, or a file it imports, is no longer the same;
- another account, another App or another Octoform version made it;
- it has expired. Here the approver has 120 minutes;
- GitHub changed since the plan was made.

A refused plan writes nothing. Start the workflow again to get a new one.

The file is not signed. Anybody who can change the workflow or its artifacts can
change what is applied, so protect the default branch of the policy repository.

## After the run

The job ends with `0` when everything was applied. Any other status means that
something is left. Start the workflow again: the new plan shows what.
