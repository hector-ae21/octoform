---
title: Report drift
description: Compare GitHub with the policy on a schedule and keep one issue up to date with the differences.
---

This workflow makes a plan every week and never applies it. While GitHub and the
policy differ, one issue holds the current plan. When they match again, the workflow
closes it.

```yaml title=".github/workflows/drift-report.yml" file="_examples/workflows/drift-report.yml"
name: Governance drift

on:
  workflow_dispatch:
  schedule:
    - cron: '17 6 * * 1'

permissions:
  contents: read

concurrency:
  group: governance-drift
  cancel-in-progress: false

env:
  OCTOFORM: '@hector21/octoform@1.6.0'
  TITLE: Governance drift

jobs:
  report:
    permissions:
      contents: read
      issues: write
    runs-on: ubuntu-latest
    timeout-minutes: 15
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

      - name: Compare GitHub with the policy
        id: plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
        run: |
          status=0
          npx --yes "$OCTOFORM" plan --config octoform.yml > plan.txt || status=$?
          echo "status=$status" >> "$GITHUB_OUTPUT"
          case "$status" in
            0 | 1 | 4) ;;
            *) exit "$status" ;;
          esac

      - name: Open, update or close the drift issue
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
          STATUS: ${{ steps.plan.outputs.status }}
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          issue=$(gh issue list --state open --search "in:title \"$TITLE\"" \
            --json number,title --jq "map(select(.title == env.TITLE)) | .[0].number // empty")

          if [ "$STATUS" = 0 ]; then
            if [ -n "$issue" ]; then
              gh issue close "$issue" --comment "GitHub matches the policy again: $RUN_URL"
            fi
            exit 0
          fi

          {
            echo "GitHub and the policy differ. [Workflow run]($RUN_URL)."
            echo
            echo '~~~~text'
            head --bytes=60000 plan.txt
            echo
            echo '~~~~'
          } > body.md
          if [ -n "$issue" ]; then
            gh issue edit "$issue" --body-file body.md
          else
            gh issue create --title "$TITLE" --body-file body.md
          fi
```

## Before you use it

- [Set up the GitHub App](github-app.md) and store `OCTOFORM_CLIENT_ID` as a variable
  and `OCTOFORM_PRIVATE_KEY` as a secret.
- Give the token step the read permissions your policy needs. The example covers
  repository settings, branches and rulesets.
- Keep the policy repository private. The issue and the log name repositories and
  settings, private ones included.

## How to read the result

| Status of `plan` | What the workflow does |
| --- | --- |
| `0` | Closes the issue, if one is open |
| `1` | Opens or updates the issue: there are changes to apply |
| `4` | Opens or updates the issue: something is blocked or could not be read |
| Any other | Fails the job, because there is no plan to report |

The workflow finds the issue by its title. A long plan is cut in the issue, and the
log of the run has all of it.

To check metadata rules instead of settings, use `audit` in the same way. The
[scheduled audit example](../examples/scheduled-audit.md) has a policy for it.
