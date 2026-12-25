/**
 * The endpoints of a repository's Actions configuration, with the policy keys
 * each one holds.
 */

import type { RepoStructure } from '../../types/index.js';

/** The members of the observed state that hold Actions configuration. */
export type ActionsPart = Extract<keyof RepoStructure, `actions${string}`>;

/** One object GitHub reads and replaces whole. */
export interface ActionsEndpoint<Part extends string = ActionsPart> {
  /** What holds its answer in the observed state. */
  part: Part;
  path: string;
  /** Its field for each policy path under `actions`. */
  fields: Readonly<Record<string, string>>;
  /** Fields an answer has to carry to count as read. */
  answers: readonly string[];
  /** GitHub offers it to private and internal repositories only. */
  privateOnly?: true;
}

const BASE = '/repos/{owner}/{repo}/actions';

/** The route of the variables, which are listed and written one at a time. */
export const VARIABLES_PATH = `${BASE}/variables`;

/** The route of one variable. */
export const VARIABLE_PATH = `${VARIABLES_PATH}/{name}`;

/** The route of the secrets, which are listed and written one at a time. */
export const SECRETS_PATH = `${BASE}/secrets`;

export const PERMISSIONS: ActionsEndpoint = {
  part: 'actionsPermissions',
  path: `${BASE}/permissions`,
  fields: {
    enabled: 'enabled',
    allowed_actions: 'allowed_actions',
    sha_pinning_required: 'sha_pinning_required',
  },
  answers: ['enabled'],
};

export const SELECTED_ACTIONS: ActionsEndpoint = {
  part: 'actionsSelected',
  path: `${BASE}/permissions/selected-actions`,
  fields: {
    'selected_actions.github_owned': 'github_owned_allowed',
    'selected_actions.verified': 'verified_allowed',
    'selected_actions.patterns': 'patterns_allowed',
  },
  answers: [],
};

export const ARTIFACT_RETENTION: ActionsEndpoint = {
  part: 'actionsRetention',
  path: `${BASE}/permissions/artifact-and-log-retention`,
  fields: { retention_days: 'days' },
  answers: ['days', 'maximum_allowed_days'],
};

export const OIDC_SUBJECT: ActionsEndpoint = {
  part: 'actionsOidc',
  path: `${BASE}/oidc/customization/sub`,
  fields: {
    'oidc_subject.use_default': 'use_default',
    'oidc_subject.claims': 'include_claim_keys',
    'oidc_subject.immutable': 'use_immutable_subject',
  },
  answers: ['use_default'],
};

/** In the order they are planned and written. */
export const ENDPOINTS: readonly ActionsEndpoint[] = [
  PERMISSIONS,
  SELECTED_ACTIONS,
  {
    part: 'actionsWorkflow',
    path: `${BASE}/permissions/workflow`,
    fields: {
      'workflow_permissions.default': 'default_workflow_permissions',
      'workflow_permissions.can_approve_pull_requests': 'can_approve_pull_request_reviews',
    },
    answers: ['default_workflow_permissions', 'can_approve_pull_request_reviews'],
  },
  {
    part: 'actionsAccess',
    path: `${BASE}/permissions/access`,
    fields: { access_level: 'access_level' },
    answers: ['access_level'],
    privateOnly: true,
  },
  {
    part: 'actionsForkApproval',
    path: `${BASE}/permissions/fork-pr-contributor-approval`,
    fields: { 'fork_pull_requests.approval': 'approval_policy' },
    answers: ['approval_policy'],
  },
  {
    part: 'actionsForkPrivate',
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
    privateOnly: true,
  },
  ARTIFACT_RETENTION,
  {
    part: 'actionsCacheRetention',
    path: `${BASE}/cache/retention-limit`,
    fields: { 'cache.retention_days': 'max_cache_retention_days' },
    answers: [],
  },
  {
    part: 'actionsCacheStorage',
    path: `${BASE}/cache/storage-limit`,
    fields: { 'cache.size_gb': 'max_cache_size_gb' },
    answers: [],
  },
  OIDC_SUBJECT,
];

/** The fields of an answer that the endpoint's update takes. */
export function storedFields(
  endpoint: Pick<ActionsEndpoint, 'fields'>,
  held: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.values(endpoint.fields).flatMap((field) =>
      held[field] === undefined ? [] : [[field, held[field]]],
    ),
  );
}

/** The value a policy manages at a dotted path, or `undefined` when it manages none. */
export function declaredAt(policy: object, path: string): unknown {
  const value = path
    .split('.')
    .reduce<unknown>(
      (held, segment) => (held as Record<string, unknown> | null | undefined)?.[segment],
      policy,
    );
  return value === null ? undefined : value;
}

/** Whether a policy manages any key of an endpoint. */
export function declaresAny(policy: object, endpoint: Pick<ActionsEndpoint, 'fields'>): boolean {
  return Object.keys(endpoint.fields).some((path) => declaredAt(policy, path) !== undefined);
}
