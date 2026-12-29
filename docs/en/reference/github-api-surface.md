---
title: GitHub API surface disposition register
description: Complete reviewed disposition of relevant REST operations and GraphQL mutations.
nav: GitHub API surface
---

This page summarizes the register published with Octoform `1.6.0`. The complete
operation-level data is in [`github-api-surface.json`](../../_assets/reference/github-api-surface.json),
a copy of the file that `scripts/generate-api-surface.mjs` generates in the
[application repository](https://github.com/hector-ae21/octoform). The tables
below are computed from that file.

## Sources

| Transport | Source |
| --- | --- |
| REST | GitHub OpenAPI `2026-03-10` at `f95a79452bdf3101fda195f9f088f469158c705a`, SHA-256 `8a634bfb82cca96f3daf1bd69f1af36d3970b68568c035f8d4b5c8111e945e54` |
| GraphQL | Public schema mutation introspection captured `2026-12-24` (288 mutations) |

Octoform sends `X-GitHub-Api-Version: 2026-03-10`, the version of that description, on
every REST request. Earlier releases sent no version, so GitHub applied its default.

GraphQL is used only for the four repository settings that REST does not expose, and to
learn which account the token of a GitHub App acts as. The register lists mutations; the
queries that read those settings are not part of it.

## Summary

| Measure | Count |
| --- | ---: |
| All dispositioned operations | 1429 |
| REST operations | 1141 |
| GraphQL mutations | 288 |
| Deprecated upstream | 48 |
| declarative operations | 75 |
| excluded operations | 12 |
| observational operations | 573 |
| operational operations | 468 |
| sensitive-declarative operations | 301 |

### Status

| Status | Operations | Meaning |
| --- | ---: | --- |
| Implemented | 292 | A released version sends it |
| Planned | 0 | A later release has it as a target |
| Not planned | 1125 | Reviewed, with the reason in the register. No release promises it |
| Excluded | 12 | Octoform will never send it |

| Release | Implemented | Planned |
| --- | ---: | ---: |
| `0.3.1` | 37 | 0 |
| `0.5.0` | 57 | 0 |
| `0.6.0` | 73 | 0 |
| `0.7.0` | 62 | 0 |
| `0.8.0` | 49 | 0 |
| `1.2.0` | 8 | 0 |
| `1.4.0` | 6 | 0 |

## REST families

| Family | Total | Observational | Declarative | Sensitive declarative | Operational | Excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| actions | 192 | 96 | 0 | 62 | 34 | 0 |
| activity | 23 | 18 | 0 | 0 | 5 | 0 |
| agents | 30 | 14 | 0 | 16 | 0 | 0 |
| apps | 11 | 9 | 0 | 0 | 2 | 0 |
| billing | 4 | 4 | 0 | 0 | 0 | 0 |
| campaigns | 5 | 2 | 0 | 0 | 3 | 0 |
| checks | 12 | 6 | 1 | 0 | 5 | 0 |
| code-quality | 4 | 3 | 0 | 1 | 0 | 0 |
| code-scanning | 26 | 15 | 0 | 3 | 8 | 0 |
| code-security | 11 | 5 | 0 | 6 | 0 | 0 |
| codespaces | 48 | 22 | 0 | 15 | 11 | 0 |
| copilot | 33 | 18 | 0 | 15 | 0 | 0 |
| copilot-spaces | 28 | 10 | 0 | 0 | 18 | 0 |
| dependabot | 26 | 13 | 1 | 9 | 3 | 0 |
| dependency-graph | 5 | 4 | 0 | 0 | 1 | 0 |
| gists | 1 | 1 | 0 | 0 | 0 | 0 |
| git | 13 | 6 | 0 | 0 | 7 | 0 |
| hosted-compute | 6 | 3 | 0 | 3 | 0 | 0 |
| interactions | 16 | 6 | 0 | 10 | 0 | 0 |
| issues | 65 | 29 | 6 | 0 | 30 | 0 |
| licenses | 1 | 1 | 0 | 0 | 0 | 0 |
| migrations | 22 | 11 | 0 | 0 | 11 | 0 |
| oidc | 5 | 2 | 0 | 3 | 0 | 0 |
| orgs | 115 | 53 | 6 | 31 | 16 | 9 |
| packages | 27 | 15 | 0 | 0 | 12 | 0 |
| private-registries | 6 | 3 | 0 | 3 | 0 | 0 |
| projects | 26 | 14 | 0 | 0 | 12 | 0 |
| pulls | 41 | 17 | 0 | 0 | 24 | 0 |
| reactions | 15 | 5 | 0 | 0 | 10 | 0 |
| repos | 202 | 106 | 45 | 19 | 30 | 2 |
| secret-scanning | 23 | 10 | 0 | 7 | 6 | 0 |
| security-advisories | 12 | 5 | 0 | 0 | 7 | 0 |
| teams | 32 | 17 | 0 | 15 | 0 | 0 |
| users | 55 | 30 | 0 | 22 | 3 | 0 |

## GraphQL mutation families

| Family | Total | Observational | Declarative | Sensitive declarative | Operational | Excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| collaboration | 59 | 0 | 9 | 0 | 50 | 0 |
| delivery | 46 | 0 | 1 | 2 | 43 | 0 |
| migrations | 3 | 0 | 0 | 0 | 3 | 0 |
| organization-governance | 62 | 0 | 0 | 40 | 21 | 1 |
| projects | 42 | 0 | 0 | 0 | 42 | 0 |
| repository-governance | 39 | 0 | 6 | 17 | 16 | 0 |
| sponsors | 9 | 0 | 0 | 0 | 9 | 0 |
| user-and-platform | 28 | 0 | 0 | 2 | 26 | 0 |

## Implemented operations

| Release | Method | Path | Operation | Disposition |
| --- | --- | --- | --- | --- |
| `v0.5.0` | GET | `/apps/{app_slug}` | `apps/get-by-slug` | observational |
| `v0.6.0` | GET | `/installation/repositories` | `apps/list-repos-accessible-to-installation` | observational |
| `v0.3.1` | GET | `/orgs/{org}` | `orgs/get` | observational |
| `v0.5.0` | PATCH | `/orgs/{org}` | `orgs/update` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/oidc/customization/properties/repo` | `oidc/list-oidc-custom-property-inclusions-for-org` | observational |
| `v0.6.0` | POST | `/orgs/{org}/actions/oidc/customization/properties/repo` | `oidc/create-oidc-custom-property-inclusion-for-org` | sensitive-declarative |
| `v0.6.0` | DELETE | `/orgs/{org}/actions/oidc/customization/properties/repo/{custom_property_name}` | `oidc/delete-oidc-custom-property-inclusion-for-org` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/oidc/customization/sub` | `oidc/get-oidc-custom-sub-template-for-org` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/oidc/customization/sub` | `oidc/update-oidc-custom-sub-template-for-org` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions` | `actions/get-github-actions-permissions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions` | `actions/set-github-actions-permissions-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/artifact-and-log-retention` | `actions/get-artifact-and-log-retention-settings-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/artifact-and-log-retention` | `actions/set-artifact-and-log-retention-settings-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/fork-pr-contributor-approval` | `actions/get-fork-pr-contributor-approval-permissions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/fork-pr-contributor-approval` | `actions/set-fork-pr-contributor-approval-permissions-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/fork-pr-workflows-private-repos` | `actions/get-private-repo-fork-pr-workflows-settings-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/fork-pr-workflows-private-repos` | `actions/set-private-repo-fork-pr-workflows-settings-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/repositories` | `actions/list-selected-repositories-enabled-github-actions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/repositories` | `actions/set-selected-repositories-enabled-github-actions-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/selected-actions` | `actions/get-allowed-actions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/selected-actions` | `actions/set-allowed-actions-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/self-hosted-runners` | `actions/get-self-hosted-runners-permissions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/self-hosted-runners` | `actions/set-self-hosted-runners-permissions-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/self-hosted-runners/repositories` | `actions/list-selected-repositories-self-hosted-runners-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/self-hosted-runners/repositories` | `actions/set-selected-repositories-self-hosted-runners-organization` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/permissions/workflow` | `actions/get-github-actions-default-workflow-permissions-organization` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/permissions/workflow` | `actions/set-github-actions-default-workflow-permissions-organization` | sensitive-declarative |
| `v1.2.0` | GET | `/orgs/{org}/actions/policies` | `actions/get-org-actions-policies` | observational |
| `v1.2.0` | POST | `/orgs/{org}/actions/policies` | `actions/create-org-actions-policy` | sensitive-declarative |
| `v1.2.0` | GET | `/orgs/{org}/actions/policies/{policy_id}` | `actions/get-org-actions-policy` | observational |
| `v1.2.0` | PUT | `/orgs/{org}/actions/policies/{policy_id}` | `actions/update-org-actions-policy` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/runner-groups` | `actions/list-self-hosted-runner-groups-for-org` | observational |
| `v0.6.0` | POST | `/orgs/{org}/actions/runner-groups` | `actions/create-self-hosted-runner-group-for-org` | sensitive-declarative |
| `v0.6.0` | DELETE | `/orgs/{org}/actions/runner-groups/{runner_group_id}` | `actions/delete-self-hosted-runner-group-from-org` | sensitive-declarative |
| `v0.6.0` | PATCH | `/orgs/{org}/actions/runner-groups/{runner_group_id}` | `actions/update-self-hosted-runner-group-for-org` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/runner-groups/{runner_group_id}/repositories` | `actions/list-repo-access-to-self-hosted-runner-group-in-org` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/runner-groups/{runner_group_id}/repositories` | `actions/set-repo-access-to-self-hosted-runner-group-in-org` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/actions/runners` | `actions/list-self-hosted-runners-for-org` | observational |
| `v0.8.0` | DELETE | `/orgs/{org}/actions/runners/{runner_id}` | `actions/delete-self-hosted-runner-from-org` | operational |
| `v0.7.0` | GET | `/orgs/{org}/actions/secrets` | `actions/list-org-secrets` | observational |
| `v0.7.0` | DELETE | `/orgs/{org}/actions/secrets/{secret_name}` | `actions/delete-org-secret` | sensitive-declarative |
| `v0.7.0` | PUT | `/orgs/{org}/actions/secrets/{secret_name}` | `actions/create-or-update-org-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/actions/secrets/{secret_name}/repositories` | `actions/list-selected-repos-for-org-secret` | observational |
| `v0.7.0` | PUT | `/orgs/{org}/actions/secrets/{secret_name}/repositories` | `actions/set-selected-repos-for-org-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/actions/secrets/public-key` | `actions/get-org-public-key` | observational |
| `v0.6.0` | GET | `/orgs/{org}/actions/variables` | `actions/list-org-variables` | observational |
| `v0.6.0` | POST | `/orgs/{org}/actions/variables` | `actions/create-org-variable` | sensitive-declarative |
| `v0.6.0` | DELETE | `/orgs/{org}/actions/variables/{name}` | `actions/delete-org-variable` | sensitive-declarative |
| `v0.6.0` | PATCH | `/orgs/{org}/actions/variables/{name}` | `actions/update-org-variable` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/actions/variables/{name}/repositories` | `actions/list-selected-repos-for-org-variable` | observational |
| `v0.6.0` | PUT | `/orgs/{org}/actions/variables/{name}/repositories` | `actions/set-selected-repos-for-org-variable` | sensitive-declarative |
| `v1.4.0` | GET | `/orgs/{org}/code-scanning/ai-scan` | `code-scanning/get-ai-scan-enablement-for-org` | observational |
| `v1.4.0` | PATCH | `/orgs/{org}/code-scanning/ai-scan` | `code-scanning/update-ai-scan-enablement-for-org` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/code-security/configurations` | `code-security/get-configurations-for-org` | observational |
| `v0.7.0` | POST | `/orgs/{org}/code-security/configurations` | `code-security/create-configuration` | sensitive-declarative |
| `v0.7.0` | DELETE | `/orgs/{org}/code-security/configurations/{configuration_id}` | `code-security/delete-configuration` | sensitive-declarative |
| `v0.7.0` | PATCH | `/orgs/{org}/code-security/configurations/{configuration_id}` | `code-security/update-configuration` | sensitive-declarative |
| `v0.7.0` | POST | `/orgs/{org}/code-security/configurations/{configuration_id}/attach` | `code-security/attach-configuration` | sensitive-declarative |
| `v0.7.0` | PUT | `/orgs/{org}/code-security/configurations/{configuration_id}/defaults` | `code-security/set-configuration-as-default` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/code-security/configurations/{configuration_id}/repositories` | `code-security/get-repositories-for-configuration` | observational |
| `v0.7.0` | GET | `/orgs/{org}/code-security/configurations/defaults` | `code-security/get-default-configurations` | observational |
| `v0.7.0` | DELETE | `/orgs/{org}/code-security/configurations/detach` | `code-security/detach-configuration` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/codespaces/secrets` | `codespaces/list-org-secrets` | observational |
| `v0.8.0` | DELETE | `/orgs/{org}/codespaces/secrets/{secret_name}` | `codespaces/delete-org-secret` | sensitive-declarative |
| `v0.8.0` | PUT | `/orgs/{org}/codespaces/secrets/{secret_name}` | `codespaces/create-or-update-org-secret` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/codespaces/secrets/{secret_name}/repositories` | `codespaces/list-selected-repos-for-org-secret` | observational |
| `v0.8.0` | PUT | `/orgs/{org}/codespaces/secrets/{secret_name}/repositories` | `codespaces/set-selected-repos-for-org-secret` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/codespaces/secrets/public-key` | `codespaces/get-org-public-key` | observational |
| `v0.8.0` | GET | `/orgs/{org}/copilot/code-review/runner` | `copilot/get-organization-code-review-runner` | observational |
| `v0.8.0` | PUT | `/orgs/{org}/copilot/code-review/runner` | `copilot/set-organization-code-review-runner` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/copilot/code-review/settings` | `copilot/get-organization-code-review-settings` | observational |
| `v0.8.0` | PATCH | `/orgs/{org}/copilot/code-review/settings` | `copilot/update-organization-code-review-settings` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/dependabot/repository-access` | `dependabot/repository-access-for-org` | observational |
| `v0.7.0` | PATCH | `/orgs/{org}/dependabot/repository-access` | `dependabot/update-repository-access-for-org` | sensitive-declarative |
| `v0.7.0` | PUT | `/orgs/{org}/dependabot/repository-access/default-level` | `dependabot/set-repository-access-default-level` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/dependabot/secrets` | `dependabot/list-org-secrets` | observational |
| `v0.7.0` | DELETE | `/orgs/{org}/dependabot/secrets/{secret_name}` | `dependabot/delete-org-secret` | sensitive-declarative |
| `v0.7.0` | PUT | `/orgs/{org}/dependabot/secrets/{secret_name}` | `dependabot/create-or-update-org-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/dependabot/secrets/{secret_name}/repositories` | `dependabot/list-selected-repos-for-org-secret` | observational |
| `v0.7.0` | PUT | `/orgs/{org}/dependabot/secrets/{secret_name}/repositories` | `dependabot/set-selected-repos-for-org-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/dependabot/secrets/public-key` | `dependabot/get-org-public-key` | observational |
| `v0.5.0` | GET | `/orgs/{org}/failed_invitations` | `orgs/list-failed-invitations` | observational |
| `v0.7.0` | GET | `/orgs/{org}/hooks` | `orgs/list-webhooks` | observational |
| `v0.7.0` | POST | `/orgs/{org}/hooks` | `orgs/create-webhook` | sensitive-declarative |
| `v0.7.0` | DELETE | `/orgs/{org}/hooks/{hook_id}` | `orgs/delete-webhook` | sensitive-declarative |
| `v0.7.0` | PATCH | `/orgs/{org}/hooks/{hook_id}` | `orgs/update-webhook` | sensitive-declarative |
| `v0.7.0` | PATCH | `/orgs/{org}/hooks/{hook_id}/config` | `orgs/update-webhook-config-for-org` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/hooks/{hook_id}/deliveries` | `orgs/list-webhook-deliveries` | observational |
| `v0.8.0` | GET | `/orgs/{org}/hooks/{hook_id}/deliveries/{delivery_id}` | `orgs/get-webhook-delivery` | observational |
| `v0.8.0` | POST | `/orgs/{org}/hooks/{hook_id}/deliveries/{delivery_id}/attempts` | `orgs/redeliver-webhook-delivery` | operational |
| `v0.8.0` | GET | `/orgs/{org}/installations` | `orgs/list-app-installations` | observational |
| `v0.8.0` | DELETE | `/orgs/{org}/interaction-limits` | `interactions/remove-restrictions-for-org` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/interaction-limits` | `interactions/get-restrictions-for-org` | observational |
| `v0.8.0` | PUT | `/orgs/{org}/interaction-limits` | `interactions/set-restrictions-for-org` | sensitive-declarative |
| `v0.8.0` | GET | `/orgs/{org}/interaction-limits/pulls/creation-cap` | `interactions/get-pull-request-creation-cap-for-org` | observational |
| `v0.8.0` | PATCH | `/orgs/{org}/interaction-limits/pulls/creation-cap` | `interactions/update-pull-request-creation-cap-for-org` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/invitations` | `orgs/list-pending-invitations` | observational |
| `v0.5.0` | POST | `/orgs/{org}/invitations` | `orgs/create-invitation` | sensitive-declarative |
| `v0.8.0` | DELETE | `/orgs/{org}/invitations/{invitation_id}` | `orgs/cancel-invitation` | operational |
| `v0.5.0` | GET | `/orgs/{org}/members` | `orgs/list-members` | observational |
| `v0.5.0` | DELETE | `/orgs/{org}/memberships/{username}` | `orgs/remove-membership-for-user` | sensitive-declarative |
| `v0.6.0` | GET | `/orgs/{org}/memberships/{username}` | `orgs/get-membership-for-user` | observational |
| `v0.5.0` | GET | `/orgs/{org}/organization-roles` | `orgs/list-org-roles` | observational |
| `v0.5.0` | GET | `/orgs/{org}/organization-roles/{role_id}/teams` | `orgs/list-org-role-teams` | observational |
| `v0.5.0` | GET | `/orgs/{org}/organization-roles/{role_id}/users` | `orgs/list-org-role-users` | observational |
| `v0.5.0` | DELETE | `/orgs/{org}/organization-roles/teams/{team_slug}/{role_id}` | `orgs/revoke-org-role-team` | sensitive-declarative |
| `v0.5.0` | PUT | `/orgs/{org}/organization-roles/teams/{team_slug}/{role_id}` | `orgs/assign-team-to-org-role` | sensitive-declarative |
| `v0.5.0` | DELETE | `/orgs/{org}/organization-roles/users/{username}/{role_id}` | `orgs/revoke-org-role-user` | sensitive-declarative |
| `v0.5.0` | PUT | `/orgs/{org}/organization-roles/users/{username}/{role_id}` | `orgs/assign-user-to-org-role` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/outside_collaborators` | `orgs/list-outside-collaborators` | observational |
| `v0.5.0` | PUT | `/orgs/{org}/outside_collaborators/{username}` | `orgs/convert-member-to-outside-collaborator` | operational |
| `v0.5.0` | GET | `/orgs/{org}/properties/schema` | `orgs/custom-properties-for-repos-get-organization-definitions` | observational |
| `v0.5.0` | DELETE | `/orgs/{org}/properties/schema/{custom_property_name}` | `orgs/custom-properties-for-repos-delete-organization-definition` | sensitive-declarative |
| `v0.3.1` | PUT | `/orgs/{org}/properties/schema/{custom_property_name}` | `orgs/custom-properties-for-repos-create-or-update-organization-definition` | sensitive-declarative |
| `v0.3.1` | GET | `/orgs/{org}/properties/values` | `orgs/custom-properties-for-repos-get-organization-values` | observational |
| `v0.3.1` | PATCH | `/orgs/{org}/properties/values` | `orgs/custom-properties-for-repos-create-or-update-organization-values` | sensitive-declarative |
| `v0.3.1` | GET | `/orgs/{org}/repos` | `repos/list-for-org` | observational |
| `v0.3.1` | GET | `/orgs/{org}/rulesets` | `repos/get-org-rulesets` | observational |
| `v0.5.0` | POST | `/orgs/{org}/rulesets` | `repos/create-org-ruleset` | declarative |
| `v0.5.0` | GET | `/orgs/{org}/rulesets/{ruleset_id}` | `repos/get-org-ruleset` | observational |
| `v0.5.0` | PUT | `/orgs/{org}/rulesets/{ruleset_id}` | `repos/update-org-ruleset` | declarative |
| `v0.7.0` | GET | `/orgs/{org}/secret-scanning/pattern-configurations` | `secret-scanning/list-org-pattern-configs` | observational |
| `v0.7.0` | PATCH | `/orgs/{org}/secret-scanning/pattern-configurations` | `secret-scanning/update-org-pattern-configs` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/settings/immutable-releases` | `orgs/get-immutable-releases-settings` | observational |
| `v0.7.0` | PUT | `/orgs/{org}/settings/immutable-releases` | `orgs/set-immutable-releases-settings` | sensitive-declarative |
| `v0.7.0` | GET | `/orgs/{org}/settings/immutable-releases/repositories` | `orgs/get-immutable-releases-settings-repositories` | observational |
| `v0.7.0` | PUT | `/orgs/{org}/settings/immutable-releases/repositories` | `orgs/set-immutable-releases-settings-repositories` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/teams` | `teams/list` | observational |
| `v0.5.0` | POST | `/orgs/{org}/teams` | `teams/create` | sensitive-declarative |
| `v0.5.0` | DELETE | `/orgs/{org}/teams/{team_slug}` | `teams/delete-in-org` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/teams/{team_slug}` | `teams/get-by-name` | observational |
| `v0.5.0` | PATCH | `/orgs/{org}/teams/{team_slug}` | `teams/update-in-org` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/teams/{team_slug}/invitations` | `teams/list-pending-invitations-in-org` | observational |
| `v0.5.0` | GET | `/orgs/{org}/teams/{team_slug}/members` | `teams/list-members-in-org` | observational |
| `v0.5.0` | DELETE | `/orgs/{org}/teams/{team_slug}/memberships/{username}` | `teams/remove-membership-for-user-in-org` | sensitive-declarative |
| `v0.5.0` | GET | `/orgs/{org}/teams/{team_slug}/memberships/{username}` | `teams/get-membership-for-user-in-org` | observational |
| `v0.5.0` | PUT | `/orgs/{org}/teams/{team_slug}/memberships/{username}` | `teams/add-or-update-membership-for-user-in-org` | sensitive-declarative |
| `v0.5.0` | DELETE | `/orgs/{org}/teams/{team_slug}/repos/{owner}/{repo}` | `teams/remove-repo-in-org` | sensitive-declarative |
| `v0.5.0` | PUT | `/orgs/{org}/teams/{team_slug}/repos/{owner}/{repo}` | `teams/add-or-update-repo-permissions-in-org` | sensitive-declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}` | `repos/get` | observational |
| `v0.3.1` | PATCH | `/repos/{owner}/{repo}` | `repos/update` | declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/cache/retention-limit` | `actions/get-actions-cache-retention-limit-for-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/cache/retention-limit` | `actions/set-actions-cache-retention-limit-for-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/cache/storage-limit` | `actions/get-actions-cache-storage-limit-for-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/cache/storage-limit` | `actions/set-actions-cache-storage-limit-for-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/oidc/customization/sub` | `actions/get-custom-oidc-sub-claim-for-repo` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/oidc/customization/sub` | `actions/set-custom-oidc-sub-claim-for-repo` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions` | `actions/get-github-actions-permissions-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions` | `actions/set-github-actions-permissions-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/access` | `actions/get-workflow-access-to-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/access` | `actions/set-workflow-access-to-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/artifact-and-log-retention` | `actions/get-artifact-and-log-retention-settings-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/artifact-and-log-retention` | `actions/set-artifact-and-log-retention-settings-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/fork-pr-contributor-approval` | `actions/get-fork-pr-contributor-approval-permissions-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/fork-pr-contributor-approval` | `actions/set-fork-pr-contributor-approval-permissions-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/fork-pr-workflows-private-repos` | `actions/get-private-repo-fork-pr-workflows-settings-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/fork-pr-workflows-private-repos` | `actions/set-private-repo-fork-pr-workflows-settings-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/selected-actions` | `actions/get-allowed-actions-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/selected-actions` | `actions/set-allowed-actions-repository` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/permissions/workflow` | `actions/get-github-actions-default-workflow-permissions-repository` | observational |
| `v0.6.0` | PUT | `/repos/{owner}/{repo}/actions/permissions/workflow` | `actions/set-github-actions-default-workflow-permissions-repository` | sensitive-declarative |
| `v1.2.0` | GET | `/repos/{owner}/{repo}/actions/policies` | `actions/get-repo-actions-policies` | observational |
| `v1.2.0` | POST | `/repos/{owner}/{repo}/actions/policies` | `actions/create-repo-actions-policy` | sensitive-declarative |
| `v1.2.0` | GET | `/repos/{owner}/{repo}/actions/policies/{policy_id}` | `actions/get-repo-actions-policy` | observational |
| `v1.2.0` | PUT | `/repos/{owner}/{repo}/actions/policies/{policy_id}` | `actions/update-repo-actions-policy` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/actions/runners` | `actions/list-self-hosted-runners-for-repo` | observational |
| `v0.8.0` | DELETE | `/repos/{owner}/{repo}/actions/runners/{runner_id}` | `actions/delete-self-hosted-runner-from-repo` | operational |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/actions/runs/{run_id}` | `actions/get-workflow-run` | observational |
| `v0.8.0` | POST | `/repos/{owner}/{repo}/actions/runs/{run_id}/cancel` | `actions/cancel-workflow-run` | operational |
| `v0.8.0` | POST | `/repos/{owner}/{repo}/actions/runs/{run_id}/rerun-failed-jobs` | `actions/re-run-workflow-failed-jobs` | operational |
| `v0.8.0` | POST | `/repos/{owner}/{repo}/actions/runs/{run_id}/rerun` | `actions/re-run-workflow` | operational |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/actions/secrets` | `actions/list-repo-secrets` | observational |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/actions/secrets/{secret_name}` | `actions/delete-repo-secret` | sensitive-declarative |
| `v0.7.0` | PUT | `/repos/{owner}/{repo}/actions/secrets/{secret_name}` | `actions/create-or-update-repo-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/actions/secrets/public-key` | `actions/get-repo-public-key` | observational |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/actions/variables` | `actions/list-repo-variables` | observational |
| `v0.6.0` | POST | `/repos/{owner}/{repo}/actions/variables` | `actions/create-repo-variable` | sensitive-declarative |
| `v0.6.0` | DELETE | `/repos/{owner}/{repo}/actions/variables/{name}` | `actions/delete-repo-variable` | sensitive-declarative |
| `v0.6.0` | PATCH | `/repos/{owner}/{repo}/actions/variables/{name}` | `actions/update-repo-variable` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/actions/workflows/{workflow_id}` | `actions/get-workflow` | observational |
| `v0.8.0` | PUT | `/repos/{owner}/{repo}/actions/workflows/{workflow_id}/disable` | `actions/disable-workflow` | operational |
| `v0.8.0` | POST | `/repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches` | `actions/create-workflow-dispatch` | operational |
| `v0.8.0` | PUT | `/repos/{owner}/{repo}/actions/workflows/{workflow_id}/enable` | `actions/enable-workflow` | operational |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/autolinks` | `repos/list-autolinks` | observational |
| `v0.7.0` | POST | `/repos/{owner}/{repo}/autolinks` | `repos/create-autolink` | declarative |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/autolinks/{autolink_id}` | `repos/delete-autolink` | declarative |
| `v0.3.1` | DELETE | `/repos/{owner}/{repo}/automated-security-fixes` | `repos/disable-automated-security-fixes` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/automated-security-fixes` | `repos/check-automated-security-fixes` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/automated-security-fixes` | `repos/enable-automated-security-fixes` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/branches/{branch}` | `repos/get-branch` | observational |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/branches/{branch}/protection` | `repos/get-branch-protection` | observational |
| `v0.5.0` | PUT | `/repos/{owner}/{repo}/branches/{branch}/protection` | `repos/update-branch-protection` | declarative |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/branches/{branch}/protection/required_signatures` | `repos/delete-commit-signature-protection` | declarative |
| `v0.5.0` | POST | `/repos/{owner}/{repo}/branches/{branch}/protection/required_signatures` | `repos/create-commit-signature-protection` | declarative |
| `v0.3.1` | POST | `/repos/{owner}/{repo}/branches/{branch}/rename` | `repos/rename-branch` | declarative |
| `v1.4.0` | GET | `/repos/{owner}/{repo}/code-scanning/ai-scan` | `code-scanning/get-ai-scan-enablement` | observational |
| `v1.4.0` | PATCH | `/repos/{owner}/{repo}/code-scanning/ai-scan` | `code-scanning/update-ai-scan-enablement` | sensitive-declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/code-scanning/default-setup` | `code-scanning/get-default-setup` | observational |
| `v0.3.1` | PATCH | `/repos/{owner}/{repo}/code-scanning/default-setup` | `code-scanning/update-default-setup` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/codespaces/secrets` | `codespaces/list-repo-secrets` | observational |
| `v0.8.0` | DELETE | `/repos/{owner}/{repo}/codespaces/secrets/{secret_name}` | `codespaces/delete-repo-secret` | sensitive-declarative |
| `v0.8.0` | PUT | `/repos/{owner}/{repo}/codespaces/secrets/{secret_name}` | `codespaces/create-or-update-repo-secret` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/codespaces/secrets/public-key` | `codespaces/get-repo-public-key` | observational |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/collaborators` | `repos/list-collaborators` | observational |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/collaborators/{username}` | `repos/remove-collaborator` | sensitive-declarative |
| `v0.5.0` | PUT | `/repos/{owner}/{repo}/collaborators/{username}` | `repos/add-collaborator` | sensitive-declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/contents/{path}` | `repos/get-content` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/contents/{path}` | `repos/create-or-update-file-contents` | declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/copilot/code-review/settings` | `copilot/get-repository-code-review-settings` | observational |
| `v0.8.0` | PATCH | `/repos/{owner}/{repo}/copilot/code-review/settings` | `copilot/update-repository-code-review-settings` | sensitive-declarative |
| `v1.4.0` | GET | `/repos/{owner}/{repo}/dependabot/runner-settings` | `dependabot/get-repository-runner-settings` | observational |
| `v1.4.0` | PUT | `/repos/{owner}/{repo}/dependabot/runner-settings` | `dependabot/set-repository-runner-settings` | declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/dependabot/secrets` | `dependabot/list-repo-secrets` | observational |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/dependabot/secrets/{secret_name}` | `dependabot/delete-repo-secret` | sensitive-declarative |
| `v0.7.0` | PUT | `/repos/{owner}/{repo}/dependabot/secrets/{secret_name}` | `dependabot/create-or-update-repo-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/dependabot/secrets/public-key` | `dependabot/get-repo-public-key` | observational |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/environments` | `repos/get-all-environments` | observational |
| `v0.6.0` | DELETE | `/repos/{owner}/{repo}/environments/{environment_name}` | `repos/delete-an-environment` | sensitive-declarative |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/environments/{environment_name}` | `repos/create-or-update-environment` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules` | `repos/get-all-deployment-protection-rules` | observational |
| `v0.6.0` | POST | `/repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules` | `repos/create-deployment-protection-rule` | sensitive-declarative |
| `v0.6.0` | DELETE | `/repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules/{protection_rule_id}` | `repos/disable-deployment-protection-rule` | sensitive-declarative |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules/apps` | `repos/list-custom-deployment-rule-integrations` | observational |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/deployment-branch-policies` | `repos/list-deployment-branch-policies` | observational |
| `v0.6.0` | POST | `/repos/{owner}/{repo}/environments/{environment_name}/deployment-branch-policies` | `repos/create-deployment-branch-policy` | sensitive-declarative |
| `v0.6.0` | DELETE | `/repos/{owner}/{repo}/environments/{environment_name}/deployment-branch-policies/{branch_policy_id}` | `repos/delete-deployment-branch-policy` | sensitive-declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/secrets` | `actions/list-environment-secrets` | observational |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/environments/{environment_name}/secrets/{secret_name}` | `actions/delete-environment-secret` | sensitive-declarative |
| `v0.7.0` | PUT | `/repos/{owner}/{repo}/environments/{environment_name}/secrets/{secret_name}` | `actions/create-or-update-environment-secret` | sensitive-declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/secrets/public-key` | `actions/get-environment-public-key` | observational |
| `v0.6.0` | GET | `/repos/{owner}/{repo}/environments/{environment_name}/variables` | `actions/list-environment-variables` | observational |
| `v0.6.0` | POST | `/repos/{owner}/{repo}/environments/{environment_name}/variables` | `actions/create-environment-variable` | sensitive-declarative |
| `v0.6.0` | DELETE | `/repos/{owner}/{repo}/environments/{environment_name}/variables/{name}` | `actions/delete-environment-variable` | sensitive-declarative |
| `v0.6.0` | PATCH | `/repos/{owner}/{repo}/environments/{environment_name}/variables/{name}` | `actions/update-environment-variable` | sensitive-declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/git/ref/{ref}` | `git/get-ref` | observational |
| `v0.3.1` | POST | `/repos/{owner}/{repo}/git/refs` | `git/create-ref` | operational |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/hooks` | `repos/list-webhooks` | observational |
| `v0.7.0` | POST | `/repos/{owner}/{repo}/hooks` | `repos/create-webhook` | sensitive-declarative |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/hooks/{hook_id}` | `repos/delete-webhook` | sensitive-declarative |
| `v0.7.0` | PATCH | `/repos/{owner}/{repo}/hooks/{hook_id}` | `repos/update-webhook` | sensitive-declarative |
| `v0.7.0` | PATCH | `/repos/{owner}/{repo}/hooks/{hook_id}/config` | `repos/update-webhook-config-for-repo` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/hooks/{hook_id}/deliveries` | `repos/list-webhook-deliveries` | observational |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/hooks/{hook_id}/deliveries/{delivery_id}` | `repos/get-webhook-delivery` | observational |
| `v0.8.0` | POST | `/repos/{owner}/{repo}/hooks/{hook_id}/deliveries/{delivery_id}/attempts` | `repos/redeliver-webhook-delivery` | operational |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/immutable-releases` | `repos/disable-immutable-releases` | declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/immutable-releases` | `repos/check-immutable-releases` | observational |
| `v0.5.0` | PUT | `/repos/{owner}/{repo}/immutable-releases` | `repos/enable-immutable-releases` | declarative |
| `v0.8.0` | DELETE | `/repos/{owner}/{repo}/interaction-limits` | `interactions/remove-restrictions-for-repo` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/interaction-limits` | `interactions/get-restrictions-for-repo` | observational |
| `v0.8.0` | PUT | `/repos/{owner}/{repo}/interaction-limits` | `interactions/set-restrictions-for-repo` | sensitive-declarative |
| `v0.8.0` | DELETE | `/repos/{owner}/{repo}/interaction-limits/pulls/bypass-list` | `interactions/remove-pull-request-bypass-list-for-repo` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/interaction-limits/pulls/bypass-list` | `interactions/get-pull-request-bypass-list-for-repo` | observational |
| `v0.8.0` | PUT | `/repos/{owner}/{repo}/interaction-limits/pulls/bypass-list` | `interactions/set-pull-request-bypass-list-for-repo` | sensitive-declarative |
| `v0.8.0` | GET | `/repos/{owner}/{repo}/interaction-limits/pulls/creation-cap` | `interactions/get-pull-request-creation-cap-for-repo` | observational |
| `v0.8.0` | PATCH | `/repos/{owner}/{repo}/interaction-limits/pulls/creation-cap` | `interactions/update-pull-request-creation-cap-for-repo` | sensitive-declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/invitations` | `repos/list-invitations` | observational |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/invitations/{invitation_id}` | `repos/delete-invitation` | sensitive-declarative |
| `v0.5.0` | PATCH | `/repos/{owner}/{repo}/invitations/{invitation_id}` | `repos/update-invitation` | sensitive-declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/keys` | `repos/list-deploy-keys` | observational |
| `v0.7.0` | POST | `/repos/{owner}/{repo}/keys` | `repos/create-deploy-key` | sensitive-declarative |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/keys/{key_id}` | `repos/delete-deploy-key` | sensitive-declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/labels` | `issues/list-labels-for-repo` | observational |
| `v0.5.0` | POST | `/repos/{owner}/{repo}/labels` | `issues/create-label` | declarative |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/labels/{name}` | `issues/delete-label` | declarative |
| `v0.5.0` | PATCH | `/repos/{owner}/{repo}/labels/{name}` | `issues/update-label` | declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/milestones` | `issues/list-milestones` | observational |
| `v0.5.0` | POST | `/repos/{owner}/{repo}/milestones` | `issues/create-milestone` | declarative |
| `v0.5.0` | DELETE | `/repos/{owner}/{repo}/milestones/{milestone_number}` | `issues/delete-milestone` | declarative |
| `v0.5.0` | PATCH | `/repos/{owner}/{repo}/milestones/{milestone_number}` | `issues/update-milestone` | declarative |
| `v0.7.0` | DELETE | `/repos/{owner}/{repo}/pages` | `repos/delete-pages-site` | declarative |
| `v0.7.0` | GET | `/repos/{owner}/{repo}/pages` | `repos/get-pages` | observational |
| `v0.7.0` | POST | `/repos/{owner}/{repo}/pages` | `repos/create-pages-site` | declarative |
| `v0.7.0` | PUT | `/repos/{owner}/{repo}/pages` | `repos/update-information-about-pages-site` | declarative |
| `v0.3.1` | DELETE | `/repos/{owner}/{repo}/private-vulnerability-reporting` | `repos/disable-private-vulnerability-reporting` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/private-vulnerability-reporting` | `repos/check-private-vulnerability-reporting` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/private-vulnerability-reporting` | `repos/enable-private-vulnerability-reporting` | declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/properties/values` | `repos/custom-properties-for-repos-get-repository-values` | observational |
| `v0.5.0` | PATCH | `/repos/{owner}/{repo}/properties/values` | `repos/custom-properties-for-repos-create-or-update-repository-values` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/rulesets` | `repos/get-repo-rulesets` | observational |
| `v0.3.1` | POST | `/repos/{owner}/{repo}/rulesets` | `repos/create-repo-ruleset` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/rulesets/{ruleset_id}` | `repos/get-repo-ruleset` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/rulesets/{ruleset_id}` | `repos/update-repo-ruleset` | declarative |
| `v0.5.0` | GET | `/repos/{owner}/{repo}/teams` | `repos/list-teams` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/topics` | `repos/replace-all-topics` | declarative |
| `v0.3.1` | DELETE | `/repos/{owner}/{repo}/vulnerability-alerts` | `repos/disable-vulnerability-alerts` | declarative |
| `v0.3.1` | GET | `/repos/{owner}/{repo}/vulnerability-alerts` | `repos/check-vulnerability-alerts` | observational |
| `v0.3.1` | PUT | `/repos/{owner}/{repo}/vulnerability-alerts` | `repos/enable-vulnerability-alerts` | declarative |
| `v0.3.1` | GET | `/user` | `users/get-authenticated` | observational |
| `v0.3.1` | GET | `/user/repos` | `repos/list-for-authenticated-user` | observational |
| `v0.3.1` | GET | `/users/{username}` | `users/get-by-username` | observational |
| `v0.3.1` | GET | `/users/{username}/repos` | `repos/list-for-user` | observational |
| `v0.5.0` | mutation | — | `updateRepository` | declarative |

Implemented means that the named release invokes the operation in at least one
bounded context. It does not make every possible use of that operation safe for
normal desired-state reconciliation.

## Operations Octoform will never perform

| Method | Path | Operation | Why it is never performed |
| --- | --- | --- | --- |
| DELETE | `/orgs/{org}` | `orgs/delete` | Organization deletion is never inferred from desired-state omission. |
| GET | `/orgs/{org}/personal-access-token-requests` | `orgs/list-pat-grant-requests` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| POST | `/orgs/{org}/personal-access-token-requests` | `orgs/review-pat-grant-requests-in-bulk` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| POST | `/orgs/{org}/personal-access-token-requests/{pat_request_id}` | `orgs/review-pat-grant-request` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| GET | `/orgs/{org}/personal-access-token-requests/{pat_request_id}/repositories` | `orgs/list-pat-grant-request-repositories` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| GET | `/orgs/{org}/personal-access-tokens` | `orgs/list-pat-grants` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| POST | `/orgs/{org}/personal-access-tokens` | `orgs/update-pat-accesses` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| POST | `/orgs/{org}/personal-access-tokens/{pat_id}` | `orgs/update-pat-access` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| GET | `/orgs/{org}/personal-access-tokens/{pat_id}/repositories` | `orgs/list-pat-grant-repositories` | Reviewing the personal access tokens of other people is a decision about each credential, not desired state. |
| DELETE | `/repos/{owner}/{repo}` | `repos/delete` | Repository deletion is never inferred from desired-state omission. |
| POST | `/repos/{owner}/{repo}/transfer` | `repos/transfer` | Ownership transfer is outside normal reconciliation. |
| mutation | — | `transferEnterpriseOrganization` | Deletion or ownership transfer is outside normal desired-state reconciliation. |

Two different reasons appear in that table. Deleting or transferring a
repository or an organization is irreversible in a way no plan can describe, so
absence must never imply it. The personal access token routes decide about the
credential of another person, one request at a time, which is not a state that a
file can describe. See
[credentials and permissions](../security/credentials-and-permissions.md).

## Regeneration and review

The register is generated in the application repository.
There, `npm run api-surface` downloads the pinned REST description and writes
`reference/github-api-surface.json` from committed review metadata, and
`npm run api-surface:check` performs the same work without writing and fails
when that file is stale. This page and the copy of the JSON file in `docs/` are
updated for each release.

To review an intentional upstream refresh:

1. Pin the official REST description's API version, commit, URL and SHA-256 in
   `reference/github-api-surface.config.json`.
2. Capture the public GraphQL mutation fields `name`, `isDeprecated` and
   `deprecationReason` with deprecated fields included.
3. Run `npm run api-surface -- --graphql-snapshot <path> --update-rest-snapshot`.
4. Inspect every source, review-metadata and generated-file diff before
   accepting it.

Ordinary generation never expands the reviewed operation set. The update flags
are deliberately explicit so API growth cannot silently enter the register.

## Interpretation

- **Observational** operations provide inventory, capability evidence, or audit data.
- **Declarative** operations can represent ordinary durable desired state.
- **Sensitive declarative** operations manage secrets, access, security, identity, or broad policy.
- **Operational** operations are transient workflows or historical events and never run as an implicit `apply` side effect.
- **Excluded** operations are outside normal reconciliation because absence must never imply deletion, transfer, or another irreversible action, or because they decide about the credential of another person.

The target of a planned operation is an intention that can change. It does not promise
that GitHub grants the operation to every owner or token. Runtime capability and permission evidence remains the
authority.
