---
title: octoform properties sync
description: Synchronize the organization custom property used for repository types.
nav: Properties sync
---

`properties sync` creates or updates the organization custom property named by
`classify.property` and records explicit `repos.<name>.type` values.

```console
octoform properties sync --config octoform.yml
octoform properties sync --config octoform.yml --yes
```

## Desired schema

The allowed property values are exactly the keys under `types`. Keeping one
source prevents a separately declared allowed-value list from diverging from
the policies those values select.

```yaml
classify:
  property: project-type

types:
  application: {}
  library: {}

repos:
  octoform:
    type: application
```

## Writes and idempotence

The command writes only schema or value differences, so a second run against
matching state is a no-op. It operates on organization custom properties and
is unavailable for personal accounts.

Repositories that the configuration excludes or does not manage, archived ones, and
ones that do not exist are left alone. A note names them.

Only that one property is synchronized. Other
[custom property definitions](../configuration/custom-properties.md) belong under
`organization.properties` and go through `plan` and `apply`.

The command shows what it would write and asks first. `--yes` skips the question, and an
unattended run needs it. Declining writes nothing.

> [!WARNING]
> **Changed in 0.6.0**
>
> Earlier versions wrote without asking. Add `--yes` to scheduled jobs.

Use it before `classify --apply` on a new organization. Review removal or
renaming of a type carefully: changing allowed values can affect repositories
whose current property value is no longer represented.

## Exit codes

| Situation | Exit |
| --- | --- |
| Synchronized, or nothing to do | `0` |
| Declined at the prompt | `1` |
| Personal account, no `classify.property`, no `types`, or invalid configuration | `2` |
| Authentication or permission failure | `3` |
| The current definition or values could not be read; nothing was written from them | `4` |
| A write or the run failed | `5` |

> [!NOTE]
> **Changed in 0.5.1**
>
> `0.5.0` exited `5` where the table says `2` or `4`, invalid configuration
> aside.

## Recovery

Restore the prior type keys and explicit assignments, then run the command
again. Octoform does not retain schema history, so retrieve former values from
version control and GitHub audit records.
