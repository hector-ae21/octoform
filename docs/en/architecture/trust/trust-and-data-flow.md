---
title: Trust and data flow
description: Identify Octoform credential, configuration, process, network, GitHub, and logging trust boundaries.
---

The data-flow view focuses on information crossing operator-controlled,
network, and GitHub-controlled boundaries.

![UML data-flow diagram of configuration, seed files, secrets, the Octoform process, saved plans, logs, the GitHub API and repository state](../../../_assets/diagrams/trust-and-data-flow.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/trust-and-data-flow.puml)

## Sensitive inputs and outputs

| Flow | Control |
| --- | --- |
| Token → process | Read from `GITHUB_TOKEN`, then `GH_TOKEN`; a library caller can pass one. Use environment injection, minimum permissions, protected secret storage, and rotation. |
| Secret values → process | Only `apply` reads them, and only from variables named `OCTOFORM_SECRET_*` that the configuration names. Pass them only to the step that applies. |
| Configuration → process | Require repository review because it selects owners, repositories, desired values, and local content. |
| Seed files → process | Octoform refuses a seed path outside the directory of the file that declares it. Review the content before permitting creation. |
| Process ↔ saved plan | Keep the file where only the people and jobs that apply it can read or replace it. Its checks show that the configuration, the token, an account or GitHub changed; they do not prove who wrote it. |
| Process ↔ GitHub | Use authenticated HTTPS; treat response fields and status codes as state and capability evidence. A request whose resolved path differs from the written one is not sent. |
| Secret values → GitHub | Each one is encrypted with the public key of its repository, environment or organization before it is sent. GitHub takes the secret of a webhook as text, under HTTPS. |
| Process → terminal | Names, values and the message of each change are escaped in findings, plans and outcomes, so they cannot carry terminal control sequences. The key of a change is printed as the configuration writes it. The error that ends a run or an account, and the errors of `properties sync`, are printed as received. |
| Process → logs | Restrict retention and audience because names, private topology, current settings, and API errors can be sensitive. |

Octoform `1.x` has no token configuration field, and rejects a
credential-shaped value written into one. It does persist a plan when asked:
`plan --out` writes a saved plan. It creates the file with owner-only permissions
where the platform supports them; a file that already exists keeps the permissions
it had. A saved plan carries no credential, but it does name private repositories
and their settings, and it is neither signed nor encrypted. It belongs to the same
confidentiality boundary as the configuration and the console output — none of
which is public-safe.

[Risks and limits](../verification/risks-and-limits.md) lists what remains for the
operator.

Use [Security and trust](../../security/index.md) for credential selection,
rotation, incident response, and automation controls.
