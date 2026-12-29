---
title: Set up a GitHub App
description: Create a GitHub App for Octoform, give it only the permissions the policy needs, and authenticate with or without a private key.
---

A GitHub App is the best credential for automation. Its tokens last one hour, reach
only the repositories of the installation, and do not depend on a person's account.

> [!NOTE]
> **Available since 0.6.0**
>
> Earlier versions could read with a token of an App, but not write or save a plan.

## Create the App

1. Open the settings of the organization or account, then **Developer settings**,
   **GitHub Apps**, **New GitHub App**.
2. Give it a name and a homepage address. Turn the webhook off: Octoform does not
   use it.
3. Select the permissions from the next section.
4. Allow the installation only on this account, and create the App.
5. Install it on the repositories Octoform manages.

Octoform sees only the repositories of the installation. A repository left out is not
in the plan, and no warning can tell you about it.

## Choose the permissions

Grant what the policy declares and nothing else.

| The policy manages | Repository permissions | Organization permissions |
| --- | --- | --- |
| Settings, security, rulesets, branch protection, collaborators | Administration | |
| Default branch name, new branches, files | Contents, and Workflows if they contain workflow files | |
| Labels and milestones | Issues | |
| Custom property values | Custom properties | |
| Actions settings | Administration, and Actions for the cache size and the OpenID Connect subject | |
| Variables of a repository | Variables | |
| Environments | Administration, Actions (read) | Members (read) for team reviewers |
| Variables and secrets of an environment | Environments | |
| Actions secrets of a repository | Secrets | |
| Dependabot secrets of a repository | Dependabot secrets | |
| Codespaces secrets of a repository | Codespaces secrets | |
| Copilot code review and the pull request cap of a repository | Administration | |
| Webhooks of a repository | Webhooks | |
| Autolinks and deploy keys | Administration | |
| GitHub Pages | Pages and Administration | |
| Access of teams to a repository | Administration | Members (read) |
| The organization's profile, member policies, rulesets and Actions settings | | Administration |
| Runner groups of the organization | | Self-hosted runners |
| Variables of the organization | | Variables |
| Actions secrets of the organization | | Secrets |
| Dependabot secrets of the organization | | Dependabot secrets |
| Codespaces secrets of the organization | | Codespaces secrets |
| Pull request cap of the organization | | Administration |
| Webhooks of the organization | | Webhooks |
| Security configurations and Dependabot access of the organization | | Administration |
| Teams, their members and organization roles | | Members, Custom organization roles (read) |
| Custom property definitions | | Custom properties (admin) |

GitHub takes only a classic token for the Copilot settings of an organization.

Choose *Read and write* for what Octoform applies. The token of a job that only plans
can ask for *read*, except for organization rulesets: GitHub asks for write there even
to read them.

`permissions.json`, attached to each
[release](https://github.com/hector-ae21/octoform/releases), lists the permission of
every route Octoform calls. It is checked against the data GitHub publishes.

## Store the credential

<!-- tabs -->

#### Private key

1. Create a private key on the page of the App.
2. Save the client ID as the variable `OCTOFORM_CLIENT_ID` of the policy
   repository.
3. Save the key as the secret `OCTOFORM_PRIVATE_KEY`. For the
   [approved apply](reviewed-apply.md), prefer a secret of the environment for the
   job that writes.
4. Delete the downloaded file.

The workflows of this section use this method.

#### OpenID Connect, without a key

The action that creates the token can identify the workflow with OpenID Connect,
so there is no private key to store or rotate. It needs a private App that belongs
to the organization of the policy repository.

Remove `private-key` from the token step, and give the job permission to request
an identity token:

```yaml
permissions:
  contents: read
  id-token: write
```

The [documentation of the action](https://github.com/actions/create-github-app-token)
has the current requirements.

<!-- /tabs -->

## Which account Octoform sees

Octoform runs as the bot account of the App, such as `my-app[bot]`. A saved plan
records that name, so another token of the same App can apply it, and a token of
another App cannot.

## The token GitHub Actions provides

`GITHUB_TOKEN` reaches only the repository of the workflow, and it cannot get the
Administration permission. It is enough to manage labels, milestones or files of that
one repository. For anything else, use an App.
