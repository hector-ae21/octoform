---
title: octoform inspect
description: See the configuration Octoform resolved, and what it believes each account supports.
nav: Inspection commands
---

Four read-only commands for answering "why did it decide that?" without
inferring the answer from a plan. None of them mutates anything.

```console
octoform inspect config       --config octoform.yml
octoform inspect config       --config octoform.yml --owner example-org --format json
octoform inspect config       --config octoform.yml --repo example-service
octoform inspect capabilities --config octoform.yml
octoform inspect capabilities --config octoform.yml --repo example-service
octoform inspect members      --config octoform.yml
octoform inspect apps         --config octoform.yml
```

## `inspect config`

Prints the fully resolved configuration for the selected accounts: imports
followed, named policies folded in, precedence applied. Offline, the same
guarantee [`config validate`](config.md) makes — it needs no token.

Use it when a repository is getting a setting you did not expect, or is not
getting one you did. The resolved shape shows which values survived
precedence, without having to trace the layers by hand.

### Where each value comes from

> [!NOTE]
> **Available since 1.1.0**
>

`--repo <name>` shows the policy of one repository, and which layer and file decided each value:

```console
octoform inspect config --config octoform.yml --repo example-service
```

```text
=== example-org ===
Repository: example-service
  type: library
  merge.allow_rebase: false              from types.library in shared.yml
  merge.delete_branch_on_merge: true     from owners.example-org.defaults in octoform.yml
  repo.homepage: (unset)                 canceled by owners.example-org.repos.example-service in octoform.yml
```

- To change a value, edit the layer it names, or declare it in a layer that
  [wins over it](../configuration/selection-and-precedence.md).
- `canceled by` means that a `null` there stops managing what a wider layer declared.
- A list has one line, because a layer replaces it whole.

The command stays offline, so it does not know a type that is only stored on GitHub. When the configuration does not say
the type of the repository, give it with `--type`:

```console
octoform inspect config --config octoform.yml --repo example-service --type library
```

With several accounts, choose one with `--owner`, or write `--repo owner/name`.

## `inspect capabilities`

Prints, for each selected account, what Octoform resolved about it and what it
can therefore do. This one does contact GitHub, because that is where the
evidence is.

```text
Organization: example-org (id 12345678) — team plan
  organization-wide rulesets: available
  no declarations that do not apply to this owner

Personal account: example-personal (id 87654321)
  organization-wide rulesets: not available
  declarations that do not apply to this owner:
    classify.property: "example-personal" is a personal account, so "classify.property" does not apply: custom properties are an organization-only feature, so repository types come from the "repos" entries in the configuration file instead.
```

Each line is evidence, not a guess:

- the account kind — organization or personal — resolved from the API rather
  than assumed from the configuration;
- GitHub's numeric identity for the account, which is stable across renames
  and is what a [saved plan](plan.md#saving-a-plan) verifies against;
- whether organization-wide rulesets are available: `available`,
  `not available`, or `unknown` when GitHub did not give an answer that settles
  it;
- every declaration in the configuration that does not apply to this kind of
  account, with the reason it does not.

### Declarations that do not apply

One declaration can be **not applicable**: `classify.property` on a personal
account, because custom properties exist only for organizations. It is reported,
never silently ignored, and it does not affect the rest of the run.

`--strict` turns that report into exit code `2`, before anything is written. It
is accepted by `audit`, `plan`, `apply`, `classify` and `properties sync`.

Everything else that only an organization can have — an `organization` block,
`access.teams`, `properties` — is planned as a **blocked change** on a personal
account instead, with its reason, and the run exits `4`. `--strict` does not
change that.

### One repository at a time

`--repo <name>` narrows the ruleset question to one repository and reports what
answered it:

```console
octoform inspect capabilities --config octoform.yml --repo example-service
```

Private-repository ruleset availability is decided per repository from a
read-only probe of the default branch's protection, so asking about the account
and asking about one of its repositories are genuinely different questions. See
[private repository capability](../configuration/branches-and-rulesets.md#private-repository-capability).

## `inspect members`

Who owns, belongs to and collaborates on the organization, which invitations
are waiting or failed, and which of the people the configuration names are in
no part of it.

It has its own page alongside the three commands that change a membership:
**[`octoform members`](members.md)**.

## `inspect apps`

> [!NOTE]
> **Available since 0.8.0**
>

Lists the GitHub Apps installed in the organization: the repositories each one reaches, its
permissions, its events, when it was installed, and whether it is suspended.

```text
Organization: example-org
  example-deployer (installation 12345678)
    repositories: selected
    permissions: contents: read, deployments: write
    events: deployment
    installed 2026-03-02T09:14:00Z, updated 2026-11-20T16:40:00Z
```

Octoform does not install, change or remove apps. A classic token needs `admin:org`.

## Output

All of them support `--format json`, wrapping their result in the versioned
envelope described in the
[execution contract](execution-contract.md#json-output). They all exit `0` on
success and `2` on a configuration or selector error; `inspect capabilities`,
`inspect members` and `inspect apps` exit `3` when the token cannot authenticate and `5` when
GitHub fails. `inspect members` and `inspect apps` exit `2` for a personal
account, which has neither.
