---
title: Minimal policy
description: Download the smallest Octoform configuration that produces a mutable plan.
---

This policy manages one explicit merge setting for every repository selected
under the owner. Everything else remains unmanaged.

## Configuration

```yaml title="octoform.yml" file="_examples/minimal/octoform.yml"
# The smallest configuration that does something: one policy, applied to
# every repository the owner has, nothing else managed.
#
# `org-name` is a placeholder, not a real account — replace it with your own
# organization or personal account before running this:
#   export GITHUB_TOKEN=...
#   octoform plan --config octoform.yml

owner: org-name

defaults:
  merge:
    delete_branch_on_merge: true
```

## Adapt and review

1. Replace `org-name` with an organization or personal account the token can
   inspect.
2. Run `octoform plan --config octoform.yml`.
3. Confirm that every listed repository should delete its source branch after
   a pull request is merged.

Omitting another setting does not reset it. Octoform manages only
`merge.delete_branch_on_merge` in this example.

## Expected plan

Repositories already configured with automatic branch deletion produce no
change. Other selected repositories produce one proposed update. If Octoform
cannot read the current setting or prove the mutation is available, it reports
a blocked operation instead of guessing.
