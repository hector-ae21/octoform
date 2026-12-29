---
title: Validate a policy
description: Check an Octoform policy in a pull request without any credential, and show what the change means.
---

This workflow checks a policy change before it is merged. It never contacts GitHub
with a token of yours, so it is safe for pull requests from forks.

```yaml title=".github/workflows/validate-policy.yml" file="_examples/workflows/validate-policy.yml"
name: Validate policy

on:
  pull_request:

permissions:
  contents: read

concurrency:
  group: validate-policy-${{ github.ref }}
  cancel-in-progress: true

env:
  OCTOFORM: '@hector21/octoform@1.6.0'

jobs:
  validate:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          path: proposed
          persist-credentials: false
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: current
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'

      - name: Validate the proposed policy
        working-directory: proposed
        run: npx --yes "$OCTOFORM" config validate --config octoform.yml

      - name: Resolve both policies
        run: |
          for side in current proposed; do
            (cd "$side" && npx --yes "$OCTOFORM" inspect config --config octoform.yml) > "$side.txt"
          done

      - name: Show what the change means
        run: |
          {
            echo '## Effective policy change'
            echo
            echo '~~~~diff'
            diff --unified=3 current.txt proposed.txt || true
            echo '~~~~'
          } >> "$GITHUB_STEP_SUMMARY"
```

## What it does

1. Checks out the proposed policy and the one it would replace.
2. Runs `config validate`. An unknown key, a wrong value, a duplicated name or a
   pasted token fails the job.
3. Resolves both policies and writes the difference to the job summary.

The third step shows the effect of the change, not only the edited lines. One line
in `defaults` or in a shared preset can change many repositories, and the summary
shows the policy each account ends up with.

## What it does not do

It does not compare the policy with GitHub, because that needs a token. The
[drift report](drift-report.md) and the [approved apply](reviewed-apply.md) do that
after the merge.

> [!WARNING]
> **Do not use `pull_request_target`**
>
> That event gives the workflow access to secrets while it works with files from
> the pull request. This workflow needs no secret, so it does not need the event.
