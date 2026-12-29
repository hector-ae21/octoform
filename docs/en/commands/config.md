---
title: octoform config
description: Validate a configuration offline, and convert a single-owner file to the multi-owner shape.
nav: Configuration commands
---

To change one setting from the command line, use [`octoform edit`](edit.md).

Both subcommands are offline. They read files, resolve them, and print what
they found. Neither contacts GitHub, and neither needs a token.

```console
octoform config validate --config octoform.yml
octoform config migrate  --config octoform.yml
octoform config migrate  --config octoform.yml --write
```

## `config validate`

Loads the configuration exactly as a GitHub-facing command would — following
imports, folding in named policies, applying precedence — and reports what
resolved, or the first error and where it is.

```text
octoform.yml is valid (configuration contract version 1).

2 owner(s):
  example-org       (3 type(s), 4 repo entry/entries declared)
  example-personal  (0 type(s), 1 repo entry/entries declared)
```

It is the fastest check in a pull request, because it needs no credentials and
no network. Every error it reports names the file and the YAML path: an
unknown key with the closest declared one, a value of the wrong kind, an
import or policy cycle with the chain that produced it, a policy reference
that was never declared, a value shaped like a credential, and a declared
owner that is not a GitHub account login.

That last check matters more than it looks. Every declared owner is asked of
the API by login, so one carrying a path separator, a control character, a
leading or trailing hyphen, or a homoglyph that merely looks like the account
you meant is caught here, with the reason, instead of returning an opaque
`404` several requests into a run.

Exit `0` when the configuration is valid, `2` when it is not.

## `config migrate`

Converts a single-owner file, where the account is named in a root `owner`
field, into the multi-owner shape, where accounts are keyed under `owners`.
The result is equivalent: the same repositories resolve to the same policy.

By default it previews, printing the converted document without touching
anything:

```console
octoform config migrate --config octoform.yml
```

`--write` updates the file in place. Comments, ordering, and formatting are
preserved — the conversion moves blocks, it does not re-serialize the
document. Because it rewrites files you are expected to keep under version
control, it refuses to run when any of them has uncommitted changes in a git
working tree, so the conversion is always reviewable as a diff. Nothing is
written unless every file can be, and if a later write fails, the files already
written are put back.

*Since 1.5.2* it also refuses when `git` cannot be run or fails, because it cannot
check the files then. It writes nothing and exits `2`. A file that `git` says is
outside a working tree is written as before, and the run says that nothing was checked.

> [!WARNING]
> **In the container image**
>
> The [image](../getting-started/installation.md) has no `git`, so there `--write`
> refuses and writes nothing. Run `config migrate` without `--write` and save the
> printed result yourself, or run `--write` outside the image.
>
> In 1.5.0 and 1.5.1 it did overwrite the files there, uncommitted changes included.

A file that already declares `owners` needs no migration and is reported as
such, with exit code `2`.

### Imports that bind bare repository names

A `repos` block at the root of an imported file is accepted beside `owner` but
rejected beside `owners`: a bare repository name identifies nothing once more
than one account can be in scope. The migration therefore converts those
imports too, moving the block under the account the root file declares. The
preview prints every file it would change, each under a `# <path>` heading.

Imports that keep repositories out of their root — declaring `types`,
`classify`, `audit` or `defaults` instead — are left as they are. An import
that declares both `owners` and a root `repos` is refused, because which account
those repositories belong to cannot be told; move that block by hand.

> [!NOTE]
> **Changed in 0.5.0**
>
> `0.4.1` refused the whole migration when an import declared `repos` at its
> root, and `0.4.0` produced a file that failed to load.

> [!WARNING]
> **Fixed in 0.5.1**
>
> An `organization` block at the root moves under the account with the other
> account-level keys. `0.5.0` left it at the root.

Migration is optional. A single-owner file keeps its exact meaning in this
release and produces the same plans; see
[document composition](../configuration/document-composition.md).
