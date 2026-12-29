---
title: octoform audit
description: Inventory repositories and report read-only compliance findings with Octoform 1.0.
nav: Audit
---

`audit` inventories repositories and evaluates the root
[`audit`](../configuration/classification-and-audit.md#audit) expectations.
It never changes GitHub state.

```console
octoform audit --config octoform.yml
octoform audit --config octoform.yml --repo example-org/octoform
```

`--repo` limits the inventory and the findings to one repository, and accepts a
qualified `owner/name`. `--fail-fast` stops after the first account that fails.
See [narrowing a run](index.md#narrowing-a-run).

## Reads

- Repositories visible for the configured owner and token.
- Repository name, visibility, archived state, description, and topics.
- Resolved type, including organization custom-property values when available.

It does not gather every detailed setting required by `plan`; audit remains a
lighter inventory operation.

## Output

The report lists discovered repositories, exclusions, owner context, and
findings such as missing descriptions, topics, or types. Archived repositories
produce no findings; they are listed by name as skipped.

`audit` has no `--format json` in this release, and asking for it is a usage
error. A gate that needs structured detail rather than a pass or fail should use
[`plan --format json`](plan.md) instead.

## Exit codes

| Situation | Exit |
| --- | --- |
| No findings | `0` |
| Findings reported | `1` |
| Configuration or selector error | `2` |
| Authentication or permission failure | `3` |
| Repository types were needed and could not be read | `4` |
| GitHub API or unexpected failure | `5` |

A scheduled job therefore fails on drift without having to interpret its
output. A pipeline that treats drift as informational should test for the exact
code rather than for success. On the `0.3` line, findings still exited `0`.

When the recorded types cannot be read, `audit` says so instead of reporting
every repository as untyped.

> [!NOTE]
> **Changed in 0.5.1**
>
> `0.5.0` ignored `--repo`, did not mention archived repositories as skipped,
> and reported unreadable types as missing ones.

## Permissions

The command requires a token accepted for repository reads. A missing token
never falls back to credentials embedded in configuration because token fields
are not accepted. Since `0.5.1` a
[token without a user](../getting-started/authentication.md#tokens-of-a-github-app),
such as the one GitHub Actions provides, is enough.

Use the [scheduled-audit example](../examples/scheduled-audit.md) and
[CI/CD guide](../automation/index.md) for a read-only automation boundary.
