---
title: CI/CD automation
description: Choose the GitHub Actions workflow for each job - validate a policy, report drift, or apply an approved plan.
nav: Automation overview
---

Each job needs a different level of trust. Keep them in separate workflows, so a
job never holds more access than its own task needs.

| Job | Workflow | Credential | Writes to GitHub |
| --- | --- | --- | --- |
| See the plan of a policy change in its pull request | [Octoform Action](octoform-action.md) | GitHub App, read only | Only the comment |
| Check a policy change in a pull request | [Validate a policy](validate-policy.md) | None | No |
| Find out when GitHub and the policy differ | [Report drift](drift-report.md) | GitHub App, read only | Only the drift issue |
| Change GitHub after somebody approved it | [Apply an approved plan](reviewed-apply.md) | GitHub App, read to plan and write to apply | Yes |

Start by checking policy changes and reporting drift. Add the approved plan when the policy has been reviewed and the
drift report shows only what you expect.

The ones that need a credential use the same GitHub App. [Set it up](github-app.md) first.

## Rules the workflows follow

- Actions are pinned to a commit, and Octoform to an exact version.
- `permissions` starts at `contents: read` and grows only where a job needs it.
- Pull requests never receive a credential of the App, except to show a plan: then it only reads, and pull
  requests from forks do not get it.
- Only one workflow run writes at a time.
- Text that comes from outside the workflow reaches a script through an
  environment variable, never inside the script itself.

The [automation patterns](../architecture/delivery/automation-patterns.md) page
explains the reasoning behind this separation.

## Run the container image in a step

*Available since 1.5.0.* In GitHub Actions, run the image from a step, after
checking out the repository:

```yaml
- name: Plan
  env:
    GITHUB_TOKEN: ${{ secrets.OCTOFORM_TOKEN }}
  run: docker run --rm -v "$PWD:/work:ro" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.0 plan
```

As with any other way of running it, the step fails with exit status `1` when the
plan finds changes.

## React to the exit status

Every command ends with a status that a job can test:

| Status | Meaning | Usual reaction |
| --- | --- | --- |
| `0` | Nothing to do, or everything was applied | Continue |
| `1` | Changes or findings are pending | Report, or ask for approval |
| `2` | The configuration or an option is wrong | Fail |
| `3` | The token was refused | Fail |
| `4` | Something is blocked, could not be read, or was refused | Report, then review |
| `5` | A write or GitHub itself failed | Fail, then plan again |

For anything more detailed, use `--format json`. See the
[execution contract](../commands/execution-contract.md).

## After a failure

A run that fails may have applied part of its changes. Keep the log, make a new
plan, and review what is left. Do not run the failed job again before that. A saved
plan that is refused writes nothing.
