---
title: Configuration reference
description: Navigate every field and policy block accepted by Octoform 1.0.
nav: Configuration overview
---

An Octoform configuration declares the GitHub state the operator intends to
manage. The root file requires only `owner`, or `version` and `owners` for
several accounts; every omitted policy value remains unmanaged.

```yaml title="octoform.yml"
owner: your-account

defaults:
  merge:
    delete_branch_on_merge: true
```

## Configuration map

### The account

| Area | Fields and decisions |
| --- | --- |
| [Document composition](document-composition.md) | `owner`, `owners`, `imports`, `policies`, `exclude`, relative paths, circular imports |
| [Selection and precedence](selection-and-precedence.md) | `defaults`, `types`, `repos`, `type`, `manage`, tri-state overrides |
| [Classification and audit](classification-and-audit.md) | `classify`, rule conditions, `audit`, read-only findings |
| [The organization block](organization.md) | `organization.profile`, `organization.members`, reach and risk |
| [Custom properties](custom-properties.md) | `organization.properties` definitions and repository `properties` values |
| [Organization rulesets](organization-rulesets.md) | `organization.rulesets` and the repositories they select |
| [Teams and membership](teams.md) | `organization.teams`, nesting, and who is on each one |
| [Actions policies](actions-policies.md) | `organization.actions_policies`: which events and people may run workflows |
| [Organization Actions settings](organization-actions.md) | `organization.actions`, runner groups, variables and secrets |
| [Organization security settings](organization-security.md) | `organization.security`: security configurations, immutable releases, push protection patterns |
| [Dependabot access](dependabot.md) | `organization.dependabot`, the repositories it may read and its secrets |
| [Webhooks](webhooks.md) | `organization.webhooks` |
| [Secrets](secrets.md) | `organization.codespaces.secrets`, beside the ones of Actions and Dependabot |
| [Copilot code review](copilot.md) | `organization.copilot.code_review`: default effort and runner |
| [Pull request cap](interactions.md) | `organization.interactions.pull_request_cap` |
| [Organization roles](roles.md) | `organization.roles`, granted to users and teams |

### The repository

| Area | Fields and decisions |
| --- | --- |
| [Repository settings](repository-settings.md) | `features`, `merge`, `repo` metadata, visibility, archive state and rename |
| [Security settings](security-settings.md) | Dependabot, secret scanning and its bypass, private reporting, CodeQL default setup and its options, immutable releases |
| [Branches and rulesets](branches-and-rulesets.md) | `default_branch`, `ensure_branches`, repository rulesets and capability evidence |
| [Ruleset rules](ruleset-rules.md) | Every target, rule and bypass actor a ruleset can carry |
| [Classic branch protection](branch-protection.md) | `branch_protection`, and why one branch takes one mechanism |
| [Repository access](access.md) | `access.users`, `access.teams`, and stating a revocation |
| [Labels and milestones](collections.md) | `labels`, `milestones`, `rename_from`, `mode: absent` |
| [Actions policies](actions-policies.md) | `actions_policies`: which events and people may run workflows |
| [Repository Actions settings](actions.md) | `actions`: what may run, with which access, and how long results are kept |
| [Environments](environments.md) | `environments`: creation, protection, variables and secrets |
| [Secrets](secrets.md) | Where the value of a secret comes from, and how to rotate it |
| [Dependabot access](dependabot.md) | `dependabot.secrets` |
| [Webhooks](webhooks.md) | `webhooks`: events, format and secret of each one |
| [Autolinks](autolinks.md) | `autolinks`: references that link to another system |
| [Deploy keys](deploy-keys.md) | `deploy_keys`: public keys that reach one repository |
| [Copilot code review](copilot.md) | `copilot.code_review`: effort, filter and what a review can use |
| [Pull request cap](interactions.md) | `interactions.pull_request_cap`: open pull requests per person, and who is exempt |
| [GitHub Pages](pages.md) | `pages`: how the site is built, its domain and HTTPS |
| [Files](files.md) | Safe `create-if-missing` repository file seeding |

[`octoform edit`](../commands/edit.md) can change one of these settings for you, in the file and on
GitHub.

Organization membership is the one area that is deliberately not declarative.
See [`octoform members`](../commands/members.md). Actions that happen once, such as running a
workflow, are [operations](../commands/ops.md).

## Common field contract

Every field page answers the same operational questions:

1. **Shape:** where the field appears and which values it accepts.
2. **Omission:** whether an absent or `null` value remains unmanaged.
3. **Resolution:** which precedence layer supplies the effective value.
4. **Observation:** which GitHub evidence Octoform reads before planning.
5. **Plan:** how drift, warnings, and blocked operations appear.
6. **Apply:** which endpoint or mutation receives an executable change.
7. **Recovery:** how to restore or stop managing the setting.

## Value semantics

Write each value with its own type. A value of another type is refused when the file loads:

| Kind | Write | Not |
| --- | --- | --- |
| Yes or no | `true`, `false` | `yes`, `on`, `'true'` |
| Number | `2` | `'2'` |
| Text that looks like something else | `'2024'`, `'000000'`, `'true'` | `2024`, `000000`, `true` |

> [!NOTE]
> **Changed in 0.9.0**
>
> Earlier versions sent such a value to GitHub as it was.

Scalar policy values are tri-state:

| Declared value | Meaning |
| --- | --- |
| A concrete value | Manage the field and converge on that value. |
| `null` | Cancel an inherited value at this narrower layer. |
| Omitted | Do not introduce a value at this layer. |

After resolution, `null` and omission both mean that the effective field is
unmanaged. Lists such as `rulesets`, `environments`, and `files` are compared
according to their resource-specific rules; they are not scalar toggles. An
empty block, such as `access:` with nothing under it,
[says nothing](document-composition.md#empty-is-not-null): it does not cancel
what it inherits.

Because `null` is already taken, every resource that can be *removed* has its
own word for it, and each one has to be written:

| To remove | Write |
| --- | --- |
| A collaborator or team grant | `none` |
| A label, milestone, team, property definition, environment, variable, secret, webhook, autolink, deploy key or Pages site | `mode: absent` |
| A repository custom property value | `''` or `[]` |

Deleting a line from the file never removes anything.

See [core concepts](../concepts/index.md) for worked precedence examples and
the [plan command](../commands/plan.md) for interpreting the resulting diff.

## Names and paths

> [!NOTE]
> **Changed in 1.3.1**
>

A request names a resource by its address, so `.` and `..` would send it to
another one. A configuration that holds either is refused when it loads, and the
message names the key:

- as the name of a repository, a branch, an environment, a label, a user, a team,
  an app or a custom property, including `rename_from`;
- as a segment of a `files[].path` or of a `file_exists`, such as `./a` or
  `a/../b`. Write the path without it.

A name from another source, such as a command argument or what GitHub returns, is
checked when the request is made. A request whose resolved path differs from the
written one is not sent, and the message starts with `Not sent:`. The change that
holds it fails, or its read is reported as [`read.failed`](../reference/codes.md#blocked-changes).

## Global boundaries

- Archived repositories are reported as skipped and receive no planned
  mutations, unless the policy is unarchiving them.
- An unreadable current value produces a blocked change, not an assumed value.
- Octoform `1.x` never deletes an undeclared ruleset, environment, branch, team,
  property definition, or repository file. Removal happens only where a policy
  states it.
- Owner plan names are not configuration. Availability is inferred from owner
  kind, visibility, permissions, and GitHub responses.
- A declaration that does not apply to the kind of account that declared it is
  reported, not silently ignored. Most are blocked changes;
  [`classify.property`](../commands/inspect.md#declarations-that-do-not-apply)
  is a note that `--strict` turns into a failure.
