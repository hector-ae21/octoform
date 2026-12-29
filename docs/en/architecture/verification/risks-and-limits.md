---
title: Risks and limits
description: Known risks and limits of Octoform 1.x, what reduces each one, and the evidence for it.
---

These are the situations in which Octoform 1.x can surprise a careful operator,
or in which it does less than expected. Each one names what the product does
about it and what is left to the operator.

## Risks when writing

| ID | Risk | What reduces it | What remains for the operator | Evidence |
| --- | --- | --- | --- | --- |
| RSK-01 | A run ends halfway, because a request fails or the token expires. GitHub has no transaction across requests. | Every change has its own outcome; what depended on a failure is not attempted. A refused token stops the run. | Read the outcomes and plan again. Nothing is rolled back. | [`execute.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/execute.test.ts), [`recovery.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/recovery.test.ts), [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md) |
| RSK-02 | Somebody changes GitHub between the reading and the write | `apply` plans in the same run; `apply --plan` reads again before the first write | A short interval remains, and it grows with the time spent at the prompt of `apply` | [`src/commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts) |
| RSK-03 | A saved plan is altered. It is not signed. | Its checks detect a changed configuration, actor, account, version or GitHub state | Protect the file. Somebody who can rewrite it can also rewrite its digests. Pass `--config`, so that it cannot choose another configuration. | [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts) |
| RSK-04 | The content of a seed file changes after the plan was reviewed | A plan shows its size and digest. `apply` does not write a file that differs from the one it planned, and a saved plan is refused | Review seed files in the same change as the configuration | [`src/resources/files/adapter.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/files/adapter.ts), [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| RSK-05 | `classify --apply`, `properties sync`, `members` and `ops` write outside a plan | Each one shows what it would write and asks. Removing a member or a runner also needs the login of the account, or `--allow-destructive`. | Read the question. In automation, `--yes` answers it for you. | [`src/commands/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/classify.ts), [`src/commands/properties.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/properties.ts), [`src/operations/operation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/operation.ts) |
| RSK-06 | An existing team moves under a parent that the same run creates, and is sent first | GitHub refuses it and it is reported as failed | Plan again: the parent exists the second time | [`src/resources/teams/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/teams/plan.ts) |
| RSK-07 | Repositories that share a property value share one request and one outcome | Up to 30 repositories a request; the failure is reported for each | Plan again to see what remains | [`apply.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/apply.test.ts) |
| RSK-08 | A team membership or a repository grant makes GitHub invite a person | A pending invitation counts as asked, so it is not repeated | Check `inspect members` for people the configuration names who are not in the organization | [`team-members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/team-members.test.ts), [`members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/members.test.ts) |
| RSK-11 | An autolink or a deploy key is replaced by removing it and creating it again, because GitHub cannot update one | The previous one is put back when the new one is refused | It does not exist for a moment. Replace a key in use when nothing is being deployed. | [`links-keys.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/links-keys.test.ts) |
| RSK-13 | Running a workflow, or sending a webhook delivery again, starts work outside GitHub's settings: a deployment, a message, a charge | The question names the workflow, its ref and its inputs, or the event and the address | Know what it does before you confirm. It cannot be taken back. | [`operations.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/operations.test.ts) |
| RSK-14 | An interaction limit on an organization reaches every public repository, also those the configuration excludes | The question says so, and the limit ends by itself | Prefer the limit of one repository | [`src/operations/interactions.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/interactions.ts) |
| RSK-15 | `edit` changes the configuration file, and an imported file can serve other accounts too | It shows the lines, says when the file is an import, and refuses a file outside the folder | Commit the change, and validate every configuration that imports the file | [`src/commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts) |

## Risks around data and credentials

| ID | Risk | What reduces it | What remains for the operator | Evidence |
| --- | --- | --- | --- | --- |
| RSK-09 | Output and saved plans name private repositories, people and settings | No credential is ever part of them | Restrict who can read logs and files, and for how long | [`credential-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/credential-safety.test.ts) |
| RSK-10 | A token can do more than the policy needs | Missing classic scopes are named before the run | Choose the narrowest token. The permissions of other token types cannot be checked in advance; a refused read says which one it was. | [`src/transports/rest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/transports/rest.ts) |
| RSK-12 | Whoever edits the configuration chooses where a secret goes | Only variables that start with `OCTOFORM_SECRET_` can be sent, and the plan shows each destination | Review a change of a secret like a change of access, and give the job only the values it needs | [`authoring-attempts.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/authoring-attempts.test.ts) |

## Limits

| ID | Limit | Effect | Evidence |
| --- | --- | --- | --- |
| LIM-01 | The token of a GitHub App cannot remove or convert an organization owner, and no guard protects a person from it | Review changes that take people off a team or a role. The guards protect only the account that runs Octoform, and here that is a bot. | [`app-identity.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/app-identity.test.ts) |
| LIM-02 | GitHub does not say which Actions settings an enterprise or an organization fixes | A setting that cannot be changed is known only when GitHub refuses it, and is then reported as blocked | [`actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/actions.test.ts), [`organization-actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/organization-actions.test.ts) |
| LIM-03 | A secret team that the token cannot see looks absent | A plan can propose to create a team that already exists | [`src/github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) |
| LIM-04 | Personal accounts have no teams, roles, organization rulesets or custom properties | The declarations are reported as not applicable or blocked | [`applicability.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/applicability.test.ts), [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts) |
| LIM-05 | `inspect config` does not say which layer a value came from | Follow the [precedence](../behavior/policy-resolution.md) by hand | [`src/commands/inspect.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/inspect.ts) |
| LIM-06 | The `apply --plan` command is not exported to library callers | An application has to read GitHub again itself before it writes a saved plan | [`src/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/index.ts) |
| LIM-08 | A write is not repeated after a network or server failure | It may have taken effect, so it ends as a failed change. Plan again to see. | [`resilience.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resilience.test.ts) |
| LIM-09 | Organization rulesets, runner groups, authoritative roles, organization webhooks and the creation of deploy keys were tested against a simulated GitHub only | Try them on a test organization first | [Traceability matrix](traceability-matrix.md#behavior-seen-on-the-real-github) |
| LIM-10 | One person maintains the project | The time to answer is not guaranteed | [`.github/SECURITY.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/SECURITY.md) |
| LIM-11 | A repository renamed in a run is not found under its new name by the organization changes of the same run | Rulesets, runner groups and variables that name it are blocked. Plan again after the rename. | [`organization-actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/organization-actions.test.ts) |
| LIM-12 | Variables are printed in plans and kept in saved plans | Never store a credential in a variable | [`actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/actions.test.ts) |
| LIM-13 | Deleting a team deletes its child teams on GitHub | The plan warns with the names of the ones the configuration does not declare | [`teams.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/teams.test.ts) |
| LIM-14 | The guards on the account of the run do not cover every way it can lose access | See [the account the run uses](../behavior/owner-reconciliation.md#the-account-the-run-uses) | [`src/resources/account.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/account.ts), [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| LIM-15 | A team can have access through an organization role, the enterprise or its parent team | [What the repository did not grant](../../configuration/access.md#access-that-does-not-come-from-the-repository) cannot be removed there, and the change is blocked | [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| LIM-16 | GitHub never returns the value of a secret | A value replaced by hand is not noticed. Use [`updated_since`](../../configuration/secrets.md#rotate-a-secret) to send yours again. | [`secrets.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/secrets.test.ts) |
| LIM-17 | GitHub keeps one date for a whole webhook | Any edit after `updated_since` counts as a rotation of its secret | [`webhooks.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/webhooks.test.ts) |
| LIM-18 | Private registries, custom secret scanning patterns, and who has Copilot or Codespaces are not managed | They stay as they are on GitHub, and no command reports them | [API surface](../../reference/github-api-surface.md) |
| LIM-19 | The Codespaces secrets, the Copilot code review settings and the pull request cap of an organization, and the removal of runners, were tested against a simulated GitHub only | Try them on a test organization first | [Traceability matrix](traceability-matrix.md#behavior-seen-on-the-real-github) |
| LIM-20 | GitHub takes only a classic token for the Copilot settings of an organization | With another token, the change is reported as blocked | [Copilot code review](../../configuration/copilot.md) |
| LIM-21 | A run uses up to 11 requests for each repository, and GitHub gives a user token 5,000 an hour | When the limit is spent, the run stops: `plan` names what it could not read, and `apply` writes nothing more. Split a large account with `--type`. | [`scale.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/scale.test.ts) |

## A contract that moves

GitHub can change its API at any time. A weekly workflow compares the reviewed
REST and GraphQL contracts with the published ones and opens an issue when they
differ. It reports; a person decides what to change. See
[`.github/workflows/api-contract-drift.yml`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/workflows/api-contract-drift.yml) and
[`github-api-drift.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-api-drift.test.ts).

Report a vulnerability in private, as the
[security overview](../../security/index.md) explains.
