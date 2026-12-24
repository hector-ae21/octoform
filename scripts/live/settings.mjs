/**
 * The organization settings with a single value the suite may change, each with
 * the value that is safe while the run lasts and the way back. A setting whose
 * current value could not be read is left out.
 */
export const LISTED_SETTINGS = [
  {
    key: 'organization.profile.location',
    path: ['profile', 'location'],
    read: ({ organization }) => organization.location,
    safe: () => 'octoform-live-test',
    changed: () => 'octoform-live-test (updated)',
    write: (github, context, value) =>
      github.write('PATCH', `/orgs/${context.owner}`, { location: value }),
  },
  {
    key: 'organization.actions.retention_days',
    path: ['actions', 'retention_days'],
    read: ({ organization }) => organization.retention?.days,
    safe: (days, { organization }) => near(days, organization.retention.maximum_allowed_days, 1),
    changed: (days, { organization }) => near(days, organization.retention.maximum_allowed_days, 2),
    write: (github, context, days) =>
      github.write('PUT', `/orgs/${context.owner}/actions/permissions/artifact-and-log-retention`, {
        days,
      }),
  },
  {
    key: 'organization.actions.workflow_permissions.default',
    path: ['actions', 'workflow_permissions', 'default'],
    read: ({ organization }) => organization.workflow?.default_workflow_permissions,
    safe: () => 'read',
    changed: () => 'read',
    write: (github, context, value) =>
      github.write('PUT', `/orgs/${context.owner}/actions/permissions/workflow`, {
        default_workflow_permissions: value,
        can_approve_pull_request_reviews:
          context.organization.workflow.can_approve_pull_request_reviews,
      }),
  },
  {
    key: 'organization.actions.fork_pull_requests.approval',
    path: ['actions', 'fork_pull_requests', 'approval'],
    read: ({ organization }) => organization.forkApproval?.approval_policy,
    safe: () => 'all_external_contributors',
    changed: () => 'first_time_contributors',
    write: (github, context, value) =>
      github.write(
        'PUT',
        `/orgs/${context.owner}/actions/permissions/fork-pr-contributor-approval`,
        { approval_policy: value },
      ),
  },
];

/** The listed settings whose current value was read. */
export function usableSettings(context) {
  return LISTED_SETTINGS.filter(
    (setting) => setting.read(context) !== undefined && setting.read(context) !== null,
  );
}

/**
 * The current values the listed settings are read from. What the account does
 * not offer is left `undefined`.
 */
export async function readOrganizationSettings(github, owner) {
  const get = async (path) => {
    const { status, body } = await github.read(path);
    if (status === 200) return body;
    if ([403, 404, 409, 422].includes(status)) return undefined;
    throw new Error(`Could not read ${path}: HTTP ${status}`);
  };
  const organization = await get(`/orgs/${owner}`);
  const actions = `/orgs/${owner}/actions/permissions`;
  return {
    location: organization?.location === null ? '' : organization?.location,
    retention: await get(`${actions}/artifact-and-log-retention`),
    workflow: await get(`${actions}/workflow`),
    forkApproval: await get(`${actions}/fork-pr-contributor-approval`),
  };
}

/** Set a value at a path inside an object, creating what is missing on the way. */
export function setAt(target, path, value) {
  let held = target;
  for (const segment of path.slice(0, -1)) held = held[segment] ??= {};
  held[path.at(-1)] = value;
}

/** A retention a few days from the current one, within what GitHub allows. */
export function near(days, maximum, distance) {
  return days + distance <= maximum ? days + distance : Math.max(days - distance, 1);
}

const REPOSITORY_FIELDS = [
  'description',
  'homepage',
  'has_issues',
  'delete_branch_on_merge',
  'allow_update_branch',
];

/** Put the test repository back as it was, for the groups of settings touched. */
export const REPOSITORY_RESTORERS = {
  settings: (github, { owner, repo, repository }) =>
    github.write(
      'PATCH',
      `/repos/${owner}/${repo}`,
      Object.fromEntries(
        REPOSITORY_FIELDS.filter((field) => repository.settings[field] !== undefined).map(
          (field) => [field, repository.settings[field] ?? ''],
        ),
      ),
    ),
  topics: (github, { owner, repo, repository }) =>
    github.write('PUT', `/repos/${owner}/${repo}/topics`, { names: repository.topics }),
  retention: (github, { owner, repo, repository }) =>
    github.write('PUT', `/repos/${owner}/${repo}/actions/permissions/artifact-and-log-retention`, {
      days: repository.retention.days,
    }),
  workflow: (github, { owner, repo, repository }) =>
    github.write('PUT', `/repos/${owner}/${repo}/actions/permissions/workflow`, {
      default_workflow_permissions: repository.workflow.default_workflow_permissions,
      can_approve_pull_request_reviews: repository.workflow.can_approve_pull_request_reviews,
    }),
};
