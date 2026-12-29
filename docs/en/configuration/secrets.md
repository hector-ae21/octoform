---
title: Secrets
description: Set, rotate and remove GitHub Actions, Dependabot and Codespaces secrets with Octoform without writing their values.
---

Octoform sets the secrets of a repository, an environment or an organization. The
configuration says where each value comes from. It never holds the value.

> [!NOTE]
> **Available since 0.7.0**
>

## Declare a secret

```yaml
repos:
  example-service:
    actions:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
        OLD_TOKEN: { mode: absent }
```

`REGISTRY_TOKEN` is the name of the secret on GitHub. `OCTOFORM_SECRET_REGISTRY` is an
environment variable that holds the value when `apply` runs.

| Field | Value | Meaning |
| --- | --- | --- |
| `from_env` | Name of a variable | Where the value is. It must start with `OCTOFORM_SECRET_` and use only capitals, digits and underscores |
| `updated_since` | Date | [Send the value again](#rotate-a-secret) if GitHub holds an older one |
| `mode` | `present`, `absent` | `absent` removes the secret and takes no other key |

The same form works in eight places:

| Secrets of | Key |
| --- | --- |
| A repository, for Actions | `actions.secrets` |
| An environment | `environments[].secrets` |
| A repository, for Dependabot | `dependabot.secrets` |
| A repository, for Codespaces (since `0.8.0`) | `codespaces.secrets` |
| An organization, for Actions | `organization.actions.secrets` |
| An organization, for Dependabot | `organization.dependabot.secrets` |
| An organization, for Codespaces (since `0.8.0`) | `organization.codespaces.secrets` |
| A webhook | [`webhooks[].secret`](webhooks.md#the-secret) |

Octoform leaves the secrets you do not name alone. GitHub ignores case in names, and so
does Octoform.

> [!WARNING]
> **Why the prefix is required**
>
> Whoever can edit the configuration could otherwise send any variable of the job to a
> repository: a cloud key, or the token Octoform itself uses. With the prefix, the person
> who sets up the job decides which values Octoform may send.

A value written in place of `from_env` is refused when the configuration loads. The error
does not repeat it. If the file was already committed, treat the value as exposed and
replace it.

## What a plan can tell

GitHub returns the name of a secret and the date it was last set, never its value. So
Octoform cannot compare values, and decides like this:

| On GitHub | Change |
| --- | --- |
| The secret is missing | Set it |
| It exists | None |
| It exists and is older than `updated_since` | Set it again |

If somebody replaces a value by hand, the plan does not notice.

The plan shows the name of the variable, not its content, and does not check that the
variable exists. A job that only plans therefore needs none of the values. A saved plan
holds only the name too.

## Rotate a secret

1. Put the new value where the job reads it.
2. Set `updated_since` to the date of the rotation:

    ```yaml
    REGISTRY_TOKEN:
      from_env: OCTOFORM_SECRET_REGISTRY
      updated_since: 2026-12-24
    ```

3. Apply. The secret is now newer than that date, so the next plan is empty.

A date means midnight UTC. If the secret was already set that same day, write a time:
`updated_since: 2026-12-24T15:30:00Z`. A moment more than a day ahead is refused, because
it would send the value on every run until then.

## Give `apply` the values

In a workflow, pass each value to the step that applies, and only to that one:

```yaml
- name: Apply the plan
  env:
    GITHUB_TOKEN: ${{ steps.token.outputs.token }}
    OCTOFORM_SECRET_REGISTRY: ${{ secrets.REGISTRY_TOKEN }}
  run: npx octoform apply --plan plan.json --yes
```

Before asking for confirmation, `apply` checks that every variable it needs is there. If
one is missing or empty, its change is blocked with the code `secret.unavailable`, the
other changes continue, and the run ends with status `4`.

## Secrets of an environment

```yaml
repos:
  example-service:
    environments:
      - name: production
        reviewers: [release-maintainer]
        secrets:
          DEPLOY_KEY: { from_env: OCTOFORM_SECRET_DEPLOY }
```

A secret waits for the protection of its environment. If the same run changes the
reviewers, the wait time, the branches and tags or the protection apps, all of that is
applied first. When `deploy_from` is `protected_branches`, the secret also waits for the branch
protection and the rulesets of the repository, because they decide which branches those are. If
any of it is blocked or fails, the secret is not sent.

## Secrets of an organization

```yaml
organization:
  actions:
    secrets:
      REGISTRY_TOKEN:
        from_env: OCTOFORM_SECRET_REGISTRY
        visibility: selected
        repositories: [example-service]
```

| Field | Value | Meaning |
| --- | --- | --- |
| `visibility` | `all`, `private`, `selected` | Which repositories may use it. A new secret needs one |
| `repositories` | List | The selected repositories. Needs `visibility: selected` |

`repositories` is complete: a repository that is not listed loses the secret. A name that
matches no repository blocks the change.

Changing `visibility` sends the value again, because GitHub changes both in one request. So
the variable has to be there. Changing only the list does not need it.

A personal account has no organization secrets. There the changes are blocked.

## Why a value comes from the environment

GitHub returns the name of a secret and when it was last set, never its value, so a plan cannot compare
what is declared with what is stored. A value cannot be in the configuration either, which is reviewed,
committed and copied into saved plans. And somebody may change the configuration who cannot read the
secrets of the job that applies it.

| Alternative | Why not |
| --- | --- |
| Accept any environment variable | It turns the right to edit the configuration into the right to read every variable of the job |
| Files, commands or a function of the caller as sources | Each one is a way to read something else from the machine. They can be added when somebody needs one |
| A hash of the value to detect changes | It would have to be stored somewhere, and Octoform keeps no state. Published, it would help to guess a weak value |
| Set every secret on every run | The plan would never be empty, and a reviewer could not tell a rotation from noise |

## How a value is protected

![UML sequence diagram of a secret: plan compares names and dates; apply reads the variable, encrypts the value, sends it once and hides it](../../_assets/diagrams/secret-lifecycle.svg)

[Open the PlantUML source](../../_assets/diagrams/sources/secret-lifecycle.puml)

- Only the variables that a planned change names are read, when it is applied.
- The name of the variable is checked when the configuration loads and again when the value is read,
  because a saved plan can be edited.
- The value is encrypted on your machine with the public key of the repository,
  environment or organization, just before it is sent. Only GitHub can decrypt it. The secret
  of a webhook is the exception: GitHub takes it as text, so only HTTPS protects it.
- Everything Octoform prints is searched for the values it has read, and `[secret]` takes
  their place. A value of fewer than four characters is not searched for.

The variables stay in the environment of the process, like the token. Do not run other
programs in the same step.

## Risk

Setting a secret is `sensitive`. Removing one is `destructive`, because GitHub cannot give
the value back; `apply` needs
[`--allow-destructive`](../commands/apply.md#destructive-changes) for it.

## Permissions

| To manage | Permission of the token |
| --- | --- |
| Actions secrets of a repository | Secrets, on the repository |
| Secrets of an environment | Environments, on the repository |
| Dependabot secrets of a repository | Dependabot secrets, on the repository |
| Codespaces secrets of a repository | Codespaces secrets, on the repository |
| Actions secrets of an organization | Secrets, on the organization |
| Dependabot secrets of an organization | Dependabot secrets, on the organization |
| Codespaces secrets of an organization | Codespaces secrets, on the organization |
| Secret of a webhook | [Webhooks](webhooks.md#permissions) |

Reading is enough to plan, except for the Codespaces secrets of a repository, which GitHub lists
only to a token that can write them. A classic token needs `repo`, and `admin:org` for the secrets
of an organization.

The Codespaces secrets of a person belong to that person, and Octoform does not manage them.
