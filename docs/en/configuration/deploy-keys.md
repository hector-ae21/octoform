---
title: Deploy keys
description: Add, change and remove the SSH deploy keys of a repository with Octoform.
---

A deploy key is an SSH key that gives a machine access to one repository. Octoform manages the
public half. The private half stays on the machine that uses it.

> [!NOTE]
> **Available since 0.7.0**
>

## `deploy_keys`

**Shape:** optional list inside a repository entry.

```yaml
repos:
  example-service:
    deploy_keys:
      - title: Build server
        key: ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f
        read_only: true
```

| Field | Value | Meaning |
| --- | --- | --- |
| `key` | Text | One line of an SSH public key. It identifies the entry. Required |
| `title` | Text | Name that GitHub shows. Required unless `mode` is `absent` |
| `read_only` | Boolean | `true` when left out. `false` lets the key write |
| `mode` | `absent` | Remove the key. Takes only `key` |

Accepted types are Ed25519, RSA, ECDSA, and the two kinds that live on a security key. The
comment at the end of the line is ignored.

Plans show the title and the fingerprint of the key, in the same form as GitHub:
`deploy_keys.SHA256:…`. Octoform leaves the keys you do not name alone.

GitHub accepts a deploy key on one repository only. Declare it in the entry of that repository,
not in `defaults` or in a type, or GitHub refuses it on the second one.

An organization can turn deploy keys off for its repositories. GitHub says so only when it refuses
one, and Octoform reports the change as blocked.

> [!CAUTION]
> **Never write a private key**
>
> The configuration is refused when it loads, and the error does not repeat the key. But the
> file already held it: create a new pair and stop using the old one.

## Keys that can write

A key with `read_only: false` can do the same as an organization member with admin access, or as
a collaborator on a personal repository. The plan shows a warning when you add one or give
write access to one that did not have it.

## Rotate a key

1. Create a new pair and add its public key as a second entry. Apply.
2. Move the machine to the new private key.
3. Change the old entry to `mode: absent`. Apply with
   [`--allow-destructive`](../commands/apply.md#destructive-changes).

## How a change is made

GitHub cannot change a deploy key. To change its title or its access, Octoform removes it and adds
it again, so it stops working for a moment. If GitHub refuses the new one, Octoform puts the
previous one back and reports the change as failed.

If the run is interrupted between the two steps, the key is missing. The next plan adds it.

## Risk

Adding or changing a key is `sensitive`. Removing one is `destructive`, because whoever uses it
loses access.

## Permissions

The token needs Administration on the repository: read to plan, write to apply. A classic token
needs `repo`.
