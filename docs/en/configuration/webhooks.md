---
title: Webhooks
description: Create, change and remove the webhooks of repositories and organizations with Octoform.
---

A webhook sends what happens in a repository or an organization to a URL. Octoform manages
the ones you declare and leaves the others alone.

> [!NOTE]
> **Available since 0.7.0**
>

<a id="webhooks_1"></a>
## `webhooks`

**Shape:** optional list inside any policy layer, or inside `organization`.

```yaml
repos:
  example-service:
    webhooks:
      - url: https://ci.example.com/github
        events: [push, pull_request]
        content_type: json
        secret: { from_env: OCTOFORM_SECRET_CI_HOOK }
      - url: https://old.example.com/github
        mode: absent
organization:
  webhooks:
    - url: https://audit.example.com/github
      events: ['*']
      content_type: json
```

| Field | Value | Meaning |
| --- | --- | --- |
| `url` | `https` or `http` URL | Where GitHub sends the events. It identifies the webhook. Required |
| `events` | List | The [events](https://docs.github.com/en/webhooks/webhook-events-and-payloads) to send. `*` means all and stands alone |
| `active` | Boolean | Whether GitHub sends anything |
| `content_type` | `json`, `form` | Format of the body |
| `insecure_ssl` | Boolean | `true` skips the check of the receiver's certificate |
| `secret` | Mapping | [Where the secret comes from](#the-secret) |
| `rename_from` | List | URLs the webhook may still have |
| `mode` | `absent` | Remove the webhook. Takes only `url` |

Only the keys you write are compared. A new webhook needs `events`.

If two stored webhooks have the same URL, Octoform cannot know which one you mean, and blocks
the change. Remove one of them on GitHub first.

To move a webhook to another URL and keep its settings and secret, write the new URL and put
the old one in `rename_from`. Octoform writes the events first and the URL after them, so the new
receiver never gets an event that you took away. If the first step fails, the URL stays.

> [!CAUTION]
> **The URL is not a place for a credential**
>
> Plans, logs and saved plans show the URL. One with a user name or a password is refused.
> Octoform cannot recognize an address that is a credential by itself, such as the incoming
> webhooks of some chat services, or one with a token in its query. Do not declare those.

## The secret

The receiver uses the secret to check that a delivery comes from GitHub. It is declared like
[every other secret](secrets.md): the configuration names an environment variable that starts
with `OCTOFORM_SECRET_`.

GitHub says whether a webhook has a secret, and nothing else about it. Octoform sets a missing
one and leaves an existing one alone. `secret: { mode: absent }` removes it.

To rotate it, set `updated_since`:

```yaml
secret:
  from_env: OCTOFORM_SECRET_CI_HOOK
  updated_since: 2026-12-24
```

> [!WARNING]
> **Any edit counts as an update**
>
> GitHub keeps one date for the whole webhook. If somebody changes its events after the date
> you wrote, Octoform takes the secret as rotated. Write the time of the rotation, such as
> `2026-12-24T15:30:00Z`, and apply soon after.

If the variable of a rotation is missing, no change of that webhook is sent. Otherwise the
other changes would move the date.

## Risk

Every change is `sensitive`, because a webhook sends data of the repository outside GitHub.
Removing a webhook or its secret is `destructive`.

Two settings add a warning to the plan: a URL that starts with `http://`, because the
deliveries can be read on the way, and `insecure_ssl: true`.

## Permissions

| To manage | Permission of the token |
| --- | --- |
| Webhooks of a repository | Webhooks, on the repository |
| Webhooks of an organization | Webhooks, on the organization |

Reading is enough to plan. A classic token needs `repo` for a repository and `admin:org_hook`
for an organization. Octoform does not check the second one before it starts: without it, the
changes are blocked because the webhooks cannot be read.

A personal account has no organization webhooks. There the changes are blocked.
