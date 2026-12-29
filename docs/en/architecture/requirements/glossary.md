---
title: Glossary
description: One precise definition for each term used by the Octoform 1.x documentation.
---

Each term has one meaning in these pages. Names in `code` are types of the
[domain model](../software/domain-model.md) or keys of the configuration.

## Accounts and scope

| Term | Definition |
| --- | --- |
| Account | A GitHub organization or a personal user account. |
| Owner | An account that the configuration declares, by login, in `owner` or `owners`. Also GitHub's word for an organization administrator; these pages then say *organization owner*. |
| Owner kind | Whether an account is an organization or a personal account, as GitHub answers. |
| Numeric identity | The number GitHub gives an account. It survives a rename, so a saved plan records it. |
| Actor | In a plan, the login the token acts as: a person, or the bot account of a GitHub App. In the requirements, a [role](actors-and-use-cases.md) that interacts with Octoform. |
| Selection | The accounts and repositories one run works on, after exclusions and after `--owner`, `--repo` and `--type`. |
| Narrowed run | A run with `--repo` or `--type`. It leaves the changes to the organization itself out. |

## Policy

| Term | Definition |
| --- | --- |
| Configuration | The YAML file given to a command, with everything it imports. |
| Policy | The desired values that apply to one repository or to the organization. |
| Named policy | A reusable set of values under `policies` that a layer lists by name. |
| Layer | One place that contributes values: root defaults, owner defaults, type, repository. |
| Precedence | The order in which layers apply. The more specific layer prevails, key by key. |
| Effective policy | What remains for one repository after every layer has been applied. |
| Type | A name for a group of repositories that share a policy. It is declared under `types` and given to a repository in the file or through a custom property. |
| Classification | Proposing a type for a repository from ordered rules about its visibility and files. |
| Managed | Declared with a value, `false` included. Octoform compares it and corrects it. |
| Unmanaged | Not declared, or canceled with `null`. Octoform does not change it. |
| Excluded | Listed in `exclude.repos`. The repository is left out of auditing, planning, applying and classification. |
| Additive | A list of people or teams that adds and corrects but never removes. It is the default. |
| Authoritative | A team membership or role that declares `authoritative: true`: whoever it does not name is removed. |
| Seed file | A local file that is created in a repository when its path does not exist there. |

## Observation

| Term | Definition |
| --- | --- |
| Observed state | What GitHub answered during this run. It is not kept afterwards. |
| Absent | GitHub answered, and there is no such value or resource. |
| Unreadable | GitHub did not give a usable answer. It is never treated as absent. |
| Capability | Whether an operation is available for this account, repository and token, with the reason. |
| Evidence | The answer from GitHub that a capability decision rests on. |
| Drift | A difference between a managed value and the observed state. |
| Finding | A repository that fails an audit rule. It is not a change and is never applied. |

## Planning and applying

| Term | Definition |
| --- | --- |
| Plan | The changes and blocked changes of a run, computed from the policy and the observed state. |
| Change | One difference Octoform would correct, with its key, current value, desired value, operation and risk. |
| Blocked | A change that is reported and not sent, with the reason: it could not be proven available or safe, or something it waits for failed. |
| Warning | A known consequence of a change that can still be applied. |
| Sensitive | A risk level: the change affects access, merge safety, or repositories beyond the one it names. Revoking an organization role and clearing a property value are sensitive. |
| Destructive | A risk level: the change deletes something GitHub does not keep, takes somebody off a team, or revokes access to a repository. It needs [its own authorization](../../commands/apply.md#destructive-changes). |
| Prerequisite | A change that has to succeed before another one is attempted. |
| Not examined | A repository that could not be read, or whose type could not be. Nothing is planned for it. |
| Skipped | An archived repository that the policy does not unarchive. |
| Diagnostic code | A stable word, such as `plan.unwritable`, that names the kind of a problem. The sentence beside it can change between versions; the code does not. The [list of codes](../../reference/codes.md) has them all. |
| Saved plan | The JSON file written by `plan --out`: the changes, plus what is needed to detect that something moved. Also called the plan artifact. It is not signed. |
| Digest | A SHA-256 value computed from the configuration or from a seed file. It shows that the content changed, not who changed it. |
| Stale | Said of a saved plan that no longer matches its configuration, its actor, its version, its time window, or GitHub. |
| Outcome | The end of an accepted change: `applied`, `failed` or `blocked`. |
| Exit class | The number a command ends with, from `0` to `5`. The [execution contract](../../commands/execution-contract.md) defines each one. |
| Convergence | Planning again after an apply finds nothing to do. |
| Operation | Something done once because a person asked for it, such as running a workflow. It is not a change: no plan holds it, and `apply` never does it. |

## Organization

| Term | Definition |
| --- | --- |
| Member | Somebody who belongs to the organization. |
| Outside collaborator | Somebody with access to some repositories who is not a member. |
| Invitation | A request to join that the person has not accepted yet. |
| Custom property | A field the organization defines and each repository answers. The definition and the value are declared in different places. |
| Ruleset | A named set of rules for branches, tags or pushes, on one repository or across the organization. |
| Runner group | A named set of self-hosted runners, with the repositories and workflows that can use it. |
| Secret | A value that workflows, Dependabot or Codespaces can use and nobody can read back from GitHub. |
| Variable | A value that is not secret and that workflows can read, on a repository, an environment or the organization. |
| Base permission | What every member can do in every repository of the organization. |
