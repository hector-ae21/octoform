---
title: Autolinks
description: Turn references such as TICKET-123 into links to another system with Octoform.
---

An autolink turns a reference in an issue, a pull request or a commit, such as `TICKET-123`,
into a link to another system.

> [!NOTE]
> **Available since 0.7.0**
>

<a id="autolinks_1"></a>
## `autolinks`

**Shape:** optional list inside any policy layer.

```yaml
defaults:
  autolinks:
    - prefix: TICKET-
      url: https://tickets.example.com/browse/TICKET-<num>
      alphanumeric: false
    - prefix: OLD-
      mode: absent
```

| Field | Value | Meaning |
| --- | --- | --- |
| `prefix` | Text | What the reference starts with. It identifies the autolink. Required |
| `url` | `https` or `http` URL | Where it links to. `<num>` is replaced by the rest of the reference |
| `alphanumeric` | Boolean | `true` accepts letters, digits and `-` after the prefix; `false`, digits only |
| `mode` | `absent` | Remove the autolink. Takes only `prefix` |

Without `alphanumeric`, a new autolink accepts letters, and one that exists keeps what it has.

GitHub ignores case in prefixes, and refuses one that begins another, such as `TICKET-` and
`TICKET-A`. Octoform refuses such a pair when the configuration loads.

Octoform leaves the autolinks you do not name alone.

## How a change is made

GitHub cannot change an autolink. Octoform removes it and creates it again. If GitHub refuses
the new one, Octoform puts the previous one back and reports the change as failed.

## Risk

Adding or changing an autolink is an ordinary change. Removing one is destructive.

## Permissions

The token needs Administration on the repository: read to plan, write to apply. A classic token
needs `repo`.
