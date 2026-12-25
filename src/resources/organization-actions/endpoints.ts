/**
 * The routes of an organization's Actions configuration, with the policy keys
 * each endpoint holds.
 */

import type { ActionsEndpoint } from '../actions/endpoints.js';

const BASE = '/orgs/{org}/actions';

export const VARIABLES_PATH = `${BASE}/variables`;
export const VARIABLE_REPOSITORIES_PATH = `${VARIABLES_PATH}/{name}/repositories`;
export const RUNNER_GROUPS_PATH = `${BASE}/runner-groups`;
export const RUNNER_GROUP_PATH = `${RUNNER_GROUPS_PATH}/{runner_group_id}`;
export const GROUP_REPOSITORIES_PATH = `${RUNNER_GROUP_PATH}/repositories`;
export const OIDC_PROPERTIES_PATH = `${BASE}/oidc/customization/properties/repo`;

/** An endpoint of an organization, named for where its answer is held. */
export type OrganizationEndpoint = ActionsEndpoint<string>;

export const PERMISSIONS: OrganizationEndpoint = {
  part: 'permissions',
  path: `${BASE}/permissions`,
  fields: {
    enabled_repositories: 'enabled_repositories',
    allowed_actions: 'allowed_actions',
    sha_pinning_required: 'sha_pinning_required',
  },
  answers: ['enabled_repositories'],
};

export const SELECTED_ACTIONS: OrganizationEndpoint = {
  part: 'selected_actions',
  path: `${BASE}/permissions/selected-actions`,
  fields: {
    'selected_actions.github_owned': 'github_owned_allowed',
    'selected_actions.verified': 'verified_allowed',
    'selected_actions.patterns': 'patterns_allowed',
  },
  answers: [],
};

export const RETENTION: OrganizationEndpoint = {
  part: 'retention',
  path: `${BASE}/permissions/artifact-and-log-retention`,
  fields: { retention_days: 'days' },
  answers: ['days', 'maximum_allowed_days'],
};

/** In the order they are planned and written. */
export const ENDPOINTS: readonly OrganizationEndpoint[] = [
  PERMISSIONS,
  SELECTED_ACTIONS,
  {
    part: 'workflow',
    path: `${BASE}/permissions/workflow`,
    fields: {
      'workflow_permissions.default': 'default_workflow_permissions',
      'workflow_permissions.can_approve_pull_requests': 'can_approve_pull_request_reviews',
    },
    answers: ['default_workflow_permissions', 'can_approve_pull_request_reviews'],
  },
  {
    part: 'fork_approval',
    path: `${BASE}/permissions/fork-pr-contributor-approval`,
    fields: { 'fork_pull_requests.approval': 'approval_policy' },
    answers: ['approval_policy'],
  },
  {
    part: 'fork_private',
    path: `${BASE}/permissions/fork-pr-workflows-private-repos`,
    fields: {
      'fork_pull_requests.private.run_workflows': 'run_workflows_from_fork_pull_requests',
      'fork_pull_requests.private.send_write_tokens': 'send_write_tokens_to_workflows',
      'fork_pull_requests.private.send_secrets_and_variables': 'send_secrets_and_variables',
      'fork_pull_requests.private.require_approval': 'require_approval_for_fork_pr_workflows',
    },
    answers: [
      'run_workflows_from_fork_pull_requests',
      'send_write_tokens_to_workflows',
      'send_secrets_and_variables',
      'require_approval_for_fork_pr_workflows',
    ],
  },
  RETENTION,
  {
    part: 'self_hosted_runners',
    path: `${BASE}/permissions/self-hosted-runners`,
    fields: { 'self_hosted_runners.enabled_repositories': 'enabled_repositories' },
    answers: ['enabled_repositories'],
  },
  {
    part: 'oidc_subject',
    path: `${BASE}/oidc/customization/sub`,
    fields: {
      'oidc_subject.claims': 'include_claim_keys',
      'oidc_subject.immutable': 'use_immutable_subject',
    },
    answers: ['include_claim_keys'],
  },
];

/** A list of selected repositories and the setting that has it read. */
export interface Selection {
  /** The policy path of the list. */
  path: string;
  /** The policy path of the setting, held by `endpoint` under `enabled_repositories`. */
  setting: string;
  endpoint: string;
  route: string;
}

export const SELECTIONS: readonly Selection[] = [
  {
    path: 'repositories',
    setting: 'enabled_repositories',
    endpoint: 'permissions',
    route: `${BASE}/permissions/repositories`,
  },
  {
    path: 'self_hosted_runners.repositories',
    setting: 'self_hosted_runners.enabled_repositories',
    endpoint: 'self_hosted_runners',
    route: `${BASE}/permissions/self-hosted-runners/repositories`,
  },
];
