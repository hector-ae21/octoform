---
title: Shared presets
description: Reuse owner-neutral Octoform policies from organization and personal-account roots.
---

These four files separate account identity from reusable policy. Both root
configurations import the same project-type and security presets.

## Organization root

```yaml title="org.octoform.yml" file="_examples/shared-presets/org.octoform.yml"
# One of two owners sharing the same presets — this one is an organization.
# Compare with personal.octoform.yml: both import the exact same two files,
# and neither preset had to be written with either owner in mind.
#
# `org-name` is a placeholder — try it against your own organization:
#   export GITHUB_TOKEN=...
#   octoform plan --config org.octoform.yml --type npm-package

owner: org-name

classify:
  rules:
    - when: { file_exists: package.json }
      type: npm-package

imports:
  - presets/npm-library.yml
  - presets/security-baseline.yml
```

## Personal-account root

```yaml title="personal.octoform.yml" file="_examples/shared-presets/personal.octoform.yml"
# The other of the two owners — a personal account this time. Same presets,
# same result: the presets know about project types and security settings,
# never about who owns the repositories.
#
# `your-username` is a placeholder — try it against your own account:
#   export GITHUB_TOKEN=...
#   octoform plan --config personal.octoform.yml --type npm-package

owner: your-username

classify:
  rules:
    - when: { file_exists: package.json }
      type: npm-package

imports:
  - presets/npm-library.yml
  - presets/security-baseline.yml
```

## Project-type preset

```yaml title="presets/npm-library.yml" file="_examples/shared-presets/presets/npm-library.yml"
# A preset: policy for one project type, with no owner of its own. Not runnable
# by itself — `octoform` requires an owner somewhere in the chain, and this
# file deliberately has none, so that importing it into the wrong account is
# impossible by construction rather than by remembering not to.
types:
  npm-package:
    environments:
      - name: npm
    rulesets:
      - name: version-branches
        target_branches: ['v*.x']
        required_approvals: 1
        required_checks: [verify]
        block_force_push: true
        block_deletion: true
```

## Security preset

```yaml title="presets/security-baseline.yml" file="_examples/shared-presets/presets/security-baseline.yml"
# A second preset, orthogonal to the first: settings that apply regardless of
# project type. Imported alongside npm-library.yml to show that presets
# compose — each contributes what it knows about, and neither needs to know
# the other exists.
defaults:
  security:
    vulnerability_alerts: true
    automated_security_fixes: true
    private_vulnerability_reporting: true
  merge:
    delete_branch_on_merge: true
```

## Composition rules

Imports resolve relative to the file that declares them. A reusable preset can
omit `owner`, while the resolved root configuration must supply `owner` or
`owners`. Policies merge by
[documented rules](../configuration/document-composition.md#how-layers-combine);
an omission or an empty block remains silent and does not erase an unrelated
value contributed by another preset.

Keep imported files in the same reviewed change as their roots. A plan should
be regenerated whenever a preset changes because every importing owner can
receive a different effective policy.
