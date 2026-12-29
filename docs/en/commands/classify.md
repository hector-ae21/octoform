---
title: octoform classify
description: Propose and optionally persist missing repository types with Octoform 1.0.
nav: Classify
---

`classify` evaluates repositories without a recorded type against ordered
[`classify.rules`](../configuration/classification-and-audit.md#classifyrules).

```console
octoform classify --config octoform.yml
octoform classify --config octoform.yml --apply
octoform classify --config octoform.yml --apply --yes
```

## Read-only proposal

Without `--apply`, the command reads repository metadata and any files named by
classification conditions, prints the first matching type, and writes nothing.
Repositories that already have a type are not re-evaluated. Unmatched
repositories remain unchanged.

This mode works for organization and personal owners. For a personal account,
the proposals can be copied into `repos.<name>.type` because there is no
organization custom property in which to store them.

## Persist proposals

`--apply` writes proposed types to the organization custom property named by
`classify.property`. It groups repositories by type to reduce API operations.
The mode requires an organization, a configured property name, and write
permission. It shows what it would write and asks first; `--yes` skips the question. It
exits `2` on a personal account, or without a property name,
instead of pretending to save the proposals. A repository with `manage: false` or
one that is archived is shown and not written.

> [!WARNING]
> **Changed in 0.6.0**
>
> Earlier versions wrote without asking. Add `--yes` to unattended runs. `--yes`
> without `--apply` is a usage error.

Run [`properties sync`](properties-sync.md) first for a new organization so
the property and its allowed type values exist.

## When something cannot be read

A proposal is never made from missing information:

- If the current property values cannot be read, nothing is written, because
  which repositories already have a type is unknown.
- If a file that a rule asks about cannot be read, that repository is left out
  and named, rather than moving on to the next rule.

Both exit `4`.

> [!WARNING]
> **Fixed in 0.5.1**
>
> `0.5.0` treated an unreadable file as an absent one. It moved on to the next
> rule and could record the wrong type. It also exited `5` for every failure,
> including the ones that now exit `2` or `4`.

## Exit codes

| Situation | Exit |
| --- | --- |
| Done, with or without proposals | `0` |
| `--apply` was declined at the prompt | `1` |
| `--apply` has nowhere to record types, or the configuration is invalid | `2` |
| Authentication or permission failure | `3` |
| Property values or a file needed by a rule could not be read | `4` |
| A write or the run failed | `5` |

Without `--apply`, proposals alone do not change the exit code.

## Boundary

Classification fills missing values. It does not reconcile an existing type
with current rules and does not cause `plan` or `apply` to persist inferred
types automatically. Change an existing type explicitly when the recorded
decision should be revised.
