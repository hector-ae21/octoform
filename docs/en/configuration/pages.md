---
title: GitHub Pages
description: Create, configure and remove the GitHub Pages site of a repository with Octoform.
---

The `pages` block sets up the GitHub Pages site of a repository: how it is built, its domain
and HTTPS. It does not write the content or the workflow that publishes it.

> [!NOTE]
> **Available since 0.7.0**
>

## `pages`

**Shape:** optional object inside any policy layer.

<!-- tabs -->

#### Built by a workflow

```yaml
repos:
  example-site:
    pages:
      build: workflow
      domain: docs.example.com
      https_enforced: true
```

#### Built from a branch

```yaml
repos:
  example-site:
    pages:
      build: branch
      source: { branch: gh-pages, path: / }
```

<!-- /tabs -->

| Field | Value | Meaning |
| --- | --- | --- |
| `build` | `workflow`, `branch` | Publish what a GitHub Actions workflow uploads, or the files of a branch |
| `source.branch` | Text | Branch to publish. Needed with `build: branch`, and only valid there |
| `source.path` | `/`, `/docs` | Folder to publish. `/` when left out |
| `domain` | Host name | Custom domain. `''` removes it |
| `https_enforced` | Boolean | Send visitors from HTTP to HTTPS |
| `mode` | `absent` | Remove the site. Takes no other key |

Only the keys you write are compared. A repository without a site needs `build` to get one.

`source` is taken as a whole: a narrower layer that writes it has to name the branch again. To
change an inherited `build: branch` to `workflow`, also write `source: null`.

If the same run creates the branch with [`ensure_branches`](branches-and-rulesets.md), the site
waits for it.

> [!WARNING]
> **The site of a private repository may be public**
>
> Who can see a site depends on the plan of the account. GitHub's API does not document a way
> to choose it, so Octoform does not manage it. The plan shows a warning when it creates the
> site of a repository that is not public.

## Domain and HTTPS

Point the DNS of the domain to GitHub first. Octoform sets the domain, but does not check it.

GitHub needs some time to issue the certificate of a new domain, and refuses to enforce HTTPS
until then. The plan shows a warning. If GitHub refuses, `https_enforced` is reported as blocked,
the domain stays, and a later run finishes the work.

## Remove the site

```yaml
repos:
  example-site:
    pages: { mode: absent }
```

The site stops being published. The branch, the workflow and the `github-pages` environment that
GitHub creates for the site stay in the repository. If a wider layer sets other keys of `pages`, write them as `null`.

## Risk

Creating a site and changing `build`, `source` or `domain` are `sensitive`: they decide what is
published and where. So is turning HTTPS off. Turning it on is an ordinary change. Removing the
site is `destructive`.

## Permissions

| To | Permission of the token on the repository |
| --- | --- |
| Plan | Pages (read) |
| Apply | Pages (write) and Administration (write) |

A classic token needs `repo`.
