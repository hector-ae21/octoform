---
title: Authenticate safely
description: Choose the narrowest suitable GitHub credential and keep it out of configuration, output, and repository history.
---

Octoform reads GitHub state before it plans anything. The credential determines
which repositories are visible, which settings can be observed, and which
operations GitHub reports as available.

## Choose the credential

| Context | Preferred credential | Why |
| --- | --- | --- |
| First interactive plan | Fine-grained personal access token | Repository selection and permissions can be kept narrow |
| Automation | [GitHub App](../automation/github-app.md) installation token | Lasts one hour, and does not depend on a person's account |
| Automation of one repository | The token GitHub Actions provides | Nothing to store, but it cannot change repository settings |
| Local use with GitHub CLI | `gh` credential exported as `GH_TOKEN`, when its access is appropriate | Octoform does not read the credential `gh` stores |

Start with repository read access. Add write permissions only after a plan
shows an operation you intend to apply and the relevant reference page names
the required permission.

## Expose the token to the process

Octoform reads `GITHUB_TOKEN`, then `GH_TOKEN`.

<!-- tabs -->

#### macOS and Linux

```bash
export GITHUB_TOKEN="your-token"
```

#### PowerShell

```powershell
$env:GITHUB_TOKEN = "your-token"
```

<!-- /tabs -->

Spaces and line breaks around the token are ignored. A token with one inside is refused with
exit `3`, and is not shown.

To use the credential of the GitHub CLI, pass it for one shell session with
`export GH_TOKEN="$(gh auth token)"`.

Do not place a token in `octoform.yml`, a committed workflow, an example,
command history, an issue, or copied plan output.

## Tokens of a GitHub App

The installation token of a GitHub App, and the token GitHub Actions provides, do not
belong to a person. Octoform runs with them as the bot account of the App, such as
`my-app[bot]`. Every command accepts them, within the permissions of the installation.

Four things are different from a personal token:

- A saved plan records the bot account. A later token of the same App can apply it; a
  token of another App cannot.
- Of a personal account, Octoform sees the repositories the installation covers.
- `members remove` and `members convert` refuse to touch an organization owner.
- A bot cannot be on a team or hold an organization role. The guards that keep you from
  locking yourself out protect the account that runs Octoform, so with an App they do not
  protect any person. Review removals of people with care.

> [!NOTE]
> **Available since 0.6.0**
>
> Before, these tokens could read, but not write or save a plan.

## Understand incomplete evidence

A token can discover a repository but still lack permission to read one of its
settings. Octoform treats that value as unreadable and blocks any dependent
mutation. It does not interpret a failed read as a disabled feature.

Likewise, commercial availability is detected from GitHub evidence for the
owner, repository visibility, operation, and current credential. Product-plan
names are not a substitute for that evidence.

## Remove the interactive token

When the session is finished, clear the variable from that shell.

<!-- tabs -->

#### macOS and Linux

```bash
unset GITHUB_TOKEN
```

#### PowerShell

```powershell
Remove-Item Env:GITHUB_TOKEN
```

<!-- /tabs -->

## Next step

[Write a deliberately small policy](first-policy.md).
