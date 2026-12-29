---
title: Repository files
description: Seed missing repository files without overwriting existing content in Octoform 1.0.
nav: Files
---

File policy copies a reviewed local source only when the target path does not
exist. Octoform intentionally has no overwrite or deletion mode.

## `files`

**Shape:** optional list inside any policy layer.

```yaml
files:
  - path: .github/dependabot.yml
    from: files/dependabot/npm.yml
    mode: create-if-missing
```

| Field | Required | Meaning |
| --- | --- | --- |
| `path` | Yes | Repository-relative destination path, without `.` or `..` segments ([since 1.3.1](index.md#names-and-paths)). |
| `from` | Yes | Local source path, relative to the configuration file declaring this entry. |
| `mode` | Yes | Must be `create-if-missing`. |
| `message` | No | Message of the commit that creates the file. Defaults to `chore: add <path>`. |
| `branch` | No | Branch to create the file on. Defaults to the repository's default branch. |

Resolving `from` against the declaring file keeps imported presets portable. It
has to stay inside that file's directory, and it has to be readable when the
configuration loads: a missing source is a configuration error, not a failed
change. The source is read locally; the destination is checked through GitHub
only for repositories whose effective policy includes the entry, and on the
branch the file would be created on.

Seeding copies a file from this machine into a repository, so these sources are refused:

- a path that leaves the directory, also through a link;
- anything inside a `.git` folder, which can hold a token;
- anything that is not a regular file.

A link that stays inside the directory is followed, and the plan shows the real path.

Set `message` where the repository's own rules constrain commit messages, and
`branch` where the default branch refuses direct pushes.

## Plan behavior

- An existing destination produces no change, regardless of its contents.
- A missing destination produces a creation change. It shows the size and the SHA-256 of
  the source, not its text.
- Changing the source afterwards makes a [saved plan](../commands/apply.md#applying-a-saved-plan)
  stale, and `apply` does not write a file that differs from the one it planned.
- A file on a branch that the same run creates waits for that branch.
- Unreadable destination state blocks creation rather than assuming absence.
- Octoform does not compare or display a replacement diff because replacement
  is not supported.

## Apply safety

The create request omits a blob `sha`. GitHub therefore rejects the request if
the file appears between observation and mutation. That race becomes a failed
change instead of an overwrite.

## Appropriate files

Use this policy for repository-local files GitHub does not inherit from a
special `.github` repository, such as workflows, `CODEOWNERS`, or
`dependabot.yml`.

`SECURITY.md`, `CONTRIBUTING.md`, and `CODE_OF_CONDUCT.md` can inherit from a
`.github` repository. Seeding a local copy stops inheritance, so do so only
when the repository deliberately needs its own version.

## Recovery

Removing the entry stops future creation checks but does not delete a file
already created. Revert or delete unwanted content through a reviewed
repository change. Octoform has no stored copy of previous file state and no
file-deletion operation.
