---
title: octoform init
description: Write a configuration from what an account already has, so that the first plan is empty.
nav: Init
---

> [!NOTE]
> **Available since 1.1.0**
>

`init` reads an account and writes a configuration that declares what it already has. The first `plan` proposes
nothing, so every later change is one that you decided.

It only reads GitHub.

```console
octoform init --owner example-org
octoform init --owner example-org --repo example-service --out example-service.yml
octoform init --owner example-org --include labels --include milestones
```

| Option | What it does |
| --- | --- |
| `--owner <login>` | The account to read. Required, and only one |
| `--repo <name>` | Read only this repository. Can be repeated |
| `--out <path>` | Where to write the file. `octoform.yml` when it is left out |
| `--include <labels\|milestones>` | Also write labels or milestones. Can be repeated |
| `--format <text\|json>` | How to print the result |

`init` never overwrites. If the file exists, it stops before it asks GitHub for anything.

## What it writes

```yaml title="octoform.yml"
version: 1
owners:
  example-org:
    organization:
      members:
        base_permission: read
    defaults:
      merge:
        delete_branch_on_merge: true
    repos:
      example-service:
        repo:
          description: Example service
          visibility: public
        rulesets:
          - name: protected-default-branch
            target_branches: [~DEFAULT_BRANCH]
            block_deletion: true
```

- What every repository has in common goes to `defaults`. **It also applies to repositories you create later.** With
  `--repo`, or when a repository could not be read, everything stays under each repository.
- Descriptions, visibility, topics and lists stay under each repository.
- Archived repositories are left out.
- [Actions policies](../configuration/actions-policies.md) are written since `1.2.0`. GitHub gives the people and apps of
  a policy as numbers, so a policy that names them is written without its `allowed_actors`, and a comment says so.
- A labeled Dependabot runner and the AI scans that are on, of repositories and of the organization, are written since
  `1.4.0`.

Before it writes the file, `init` plans with it. Whatever would propose a change is taken out and named in a
comment.

## What it leaves out

The file starts with a comment that says what `init` never writes:

- secrets and variables, because GitHub does not return their values;
- Pages, files, deploy keys, Copilot, Dependabot, Codespaces and interaction limits;
- security configurations, runner groups and the Actions settings of an organization;
- classic protection of branches other than the default one.

A comment beside each repository, or beside the account, says what could not be written and why. The most common reasons are a
token without permission, a feature that the plan of the account does not include, and a rule that Octoform does
not model. What is left out is [not managed](../configuration/selection-and-precedence.md), so Octoform does not
touch it.

> [!WARNING]
> **Read the file before you publish it**
>
> It holds the names and settings of private repositories, and the members of teams. `init` leaves out
> webhooks whose address may contain a credential, and values that look like a token.

## Next steps

1. Read the file, and delete what you do not want to manage.
2. Run [`octoform plan`](plan.md). It proposes nothing.
3. Change one value, and run it again.

## Exit status

| Status | Meaning |
| --- | --- |
| `0` | The file was written |
| `2` | An option is wrong, or the file already exists |
| `3` | GitHub did not accept the token |
| `4` | The file was written, but a repository could not be read and is not in it |
| `5` | GitHub failed, or the plan of the file could not be made empty. Nothing was written |

A classic token needs `repo`. For an organization it also needs `read:org`, or some of its settings are left out. See
[credentials and permissions](../security/credentials-and-permissions.md).
