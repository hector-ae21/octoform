import { ORGANIZATION_RULESET, TEST_NAME, VARIABLE_NAME, sameName } from './names.mjs';
import { setAt, usableSettings, near } from './settings.mjs';

const PATTERN = [TEST_NAME, '*'].join('/');
const NEXT_PATTERN = [`${TEST_NAME}-release`, '*'].join('/');
const DESCRIPTION = 'Temporary, created by the live suite';

/** Environments of a private repository are not offered to a free organization. */
const hasEnvironments = (context) => !(context.private && context.free);

/** Change prefixes a free organization is expected to have blocked. */
function expectedBlocked(context) {
  if (!context.free) return [];
  return [
    'organization.rulesets.',
    'organization.roles.',
    ...(context.private ? ['rulesets.', 'branch_protection.'] : []),
  ];
}

const document = (context, organization, repository) => ({
  version: 1,
  owners: {
    [context.owner]: {
      ...(organization && Object.keys(organization).length > 0 ? { organization } : {}),
      ...(repository ? { repos: { [context.repo]: repository } } : {}),
    },
  },
});

/** Declare each usable listed setting of a group with the value `pick` gives. */
function declareSettings(organization, context, pick, wanted = () => true) {
  for (const setting of usableSettings(context).filter(wanted)) {
    setAt(organization, setting.path, pick(setting, setting.read(context)));
  }
  return organization;
}

const isProfile = (setting) => setting.path[0] === 'profile';

/** The first or the second value of everything the suite manages. */
function full(context, second) {
  const pick = (first, then) => (second ? then : first);
  const { settings, retention, workflow } = context.repository;
  const organization = declareSettings(
    {
      properties: {
        [TEST_NAME]: {
          value_type: 'string',
          description: pick(DESCRIPTION, `${DESCRIPTION}, updated`),
          values_editable_by: pick('org_actors', 'org_and_repo_actors'),
        },
      },
      teams: {
        [TEST_NAME]: {
          name: TEST_NAME,
          description: pick(DESCRIPTION, `${DESCRIPTION}, updated`),
          privacy: pick('closed', 'secret'),
          notifications: pick(true, false),
          membership: { maintainers: [context.actor] },
        },
      },
      ...(context.role ? { roles: { [context.role]: { teams: [TEST_NAME] } } } : {}),
      rulesets: [
        {
          name: ORGANIZATION_RULESET,
          enforcement: 'disabled',
          target_branches: [PATTERN],
          block_force_push: true,
          block_deletion: second,
          repositories: { include: [context.repo] },
        },
      ],
    },
    context,
    (setting, held) => (second ? setting.changed(held, context) : setting.safe(held, context)),
    isProfile,
  );
  const repository = {
    features: { issues: pick(!settings.has_issues, settings.has_issues) },
    merge: {
      delete_branch_on_merge: pick(
        !settings.delete_branch_on_merge,
        settings.delete_branch_on_merge,
      ),
      allow_update_branch: pick(!settings.allow_update_branch, settings.allow_update_branch),
    },
    repo: {
      description: pick(DESCRIPTION, `${DESCRIPTION}, updated`),
      homepage: pick('https://example.org/first', 'https://example.org/second'),
      topics: pick([TEST_NAME], [TEST_NAME, 'updated']),
    },
    access: { teams: { [TEST_NAME]: pick('write', 'maintain') } },
    properties: { [TEST_NAME]: pick('alpha', 'beta') },
    labels: [
      {
        name: TEST_NAME,
        color: pick('#0E8A16', '#D93F0B'),
        description: pick(DESCRIPTION, `${DESCRIPTION}, updated`),
      },
    ],
    milestones: [
      {
        title: TEST_NAME,
        description: pick(DESCRIPTION, `${DESCRIPTION}, updated`),
        state: pick('open', 'closed'),
      },
    ],
    rulesets: [
      {
        name: TEST_NAME,
        enforcement: 'disabled',
        target_branches: [PATTERN],
        block_force_push: true,
        require_pull_request: true,
        required_approvals: pick(0, 1),
        required_checks: [TEST_NAME],
      },
    ],
    ...(context.branch
      ? {
          branch_protection: [
            {
              branch: context.branch,
              enforce_admins: false,
              required_checks: [TEST_NAME],
              strict_required_checks: second,
            },
          ],
        }
      : {}),
    ...(hasEnvironments(context)
      ? {
          environments: [
            {
              name: TEST_NAME,
              reviewers: [context.actor],
              prevent_self_review: pick(true, false),
              wait_minutes: pick(5, 10),
              deploy_from: { branches: pick([PATTERN], [NEXT_PATTERN]) },
              variables: { [VARIABLE_NAME]: pick('alpha', 'beta') },
            },
          ],
        }
      : {}),
    actions: {
      variables: { [VARIABLE_NAME]: pick('alpha', 'beta') },
      ...(retention
        ? {
            retention_days: near(retention.days, retention.maximum_allowed_days, pick(1, 2)),
          }
        : {}),
      ...(workflow ? { workflow_permissions: { default: 'read' } } : {}),
    },
  };
  return document(context, organization, repository);
}

/** One key of each resource, so that everything else it holds has to survive. */
function partial(context) {
  const organization = {
    properties: {
      [TEST_NAME]: { value_type: 'string', description: `${DESCRIPTION}, one key` },
    },
    teams: { [TEST_NAME]: { description: `${DESCRIPTION}, one key` } },
  };
  const repository = {
    labels: [{ name: TEST_NAME, color: '#1D76DB' }],
    milestones: [{ title: TEST_NAME, description: `${DESCRIPTION}, one key` }],
    rulesets: [
      {
        name: TEST_NAME,
        target_branches: [PATTERN],
        require_pull_request: true,
        required_approvals: 2,
      },
    ],
    ...(context.branch
      ? { branch_protection: [{ branch: context.branch, strict_required_checks: false }] }
      : {}),
    ...(hasEnvironments(context) ? { environments: [{ name: TEST_NAME, wait_minutes: 15 }] } : {}),
  };
  return document(context, organization, repository);
}

/**
 * What has to read the same before and after the one-key step. A `find` picks
 * one entry of a list, and `pick` the fields that have to survive.
 */
function survivors(context) {
  const org = `/orgs/${context.owner}`;
  const repo = `/repos/${context.owner}/${context.repo}`;
  const named = (field) => (list) => list.find((entry) => sameName(entry[field], TEST_NAME));
  return [
    {
      label: 'property definition',
      path: `${org}/properties/schema/${TEST_NAME}`,
      pick: ({ value_type, values_editable_by }) => ({ value_type, values_editable_by }),
    },
    {
      label: 'team',
      path: `${org}/teams/${TEST_NAME}`,
      pick: ({ name, privacy, notification_setting }) => ({ name, privacy, notification_setting }),
    },
    {
      label: 'label',
      path: `${repo}/labels/${TEST_NAME}`,
      pick: ({ name, description }) => ({ name, description }),
    },
    {
      label: 'milestone',
      path: `${repo}/milestones?state=all`,
      find: named('title'),
      pick: ({ title, state }) => ({ title, state }),
    },
    {
      label: 'ruleset',
      path: `${repo}/rulesets`,
      find: named('name'),
      follow: (found) => `${repo}/rulesets/${found.id}`,
      pick: ({ enforcement, conditions, bypass_actors, rules }) => ({
        enforcement,
        conditions,
        bypass_actors,
        rules: rules.filter((rule) => rule.type !== 'pull_request'),
      }),
    },
    ...(context.branch
      ? [
          {
            label: 'branch protection',
            path: `${repo}/branches/${encodeURIComponent(context.branch)}/protection`,
            pick: ({ required_status_checks: checks, enforce_admins: admins }) => ({
              checks: checks?.checks,
              enforce_admins: admins?.enabled,
            }),
          },
        ]
      : []),
    ...(hasEnvironments(context)
      ? [
          {
            label: 'environment',
            path: `${repo}/environments/${TEST_NAME}`,
            pick: ({ protection_rules: rules, deployment_branch_policy }) => ({
              reviewers: rules
                .filter((rule) => rule.type === 'required_reviewers')
                .map((rule) => ({
                  prevent_self_review: rule.prevent_self_review,
                  logins: rule.reviewers.map((entry) => entry.reviewer?.login),
                })),
              deployment_branch_policy,
            }),
          },
        ]
      : []),
  ];
}

function savedPolicy(context, color) {
  return document(context, undefined, {
    labels: [{ name: TEST_NAME, color, description: DESCRIPTION }],
  });
}

function savedSteps(context) {
  const label = `/repos/${context.owner}/${context.repo}/labels/${TEST_NAME}`;
  return [
    { kind: 'saved', name: 'apply a saved plan', policy: savedPolicy(context, '#5319E7') },
    {
      kind: 'stale',
      name: 'refuse a stale saved plan',
      policy: savedPolicy(context, '#1D76DB'),
      disturb: {
        change: { repo: context.repo, key: `labels.${TEST_NAME}` },
        method: 'PATCH',
        path: label,
        body: { color: 'fbca04' },
      },
    },
  ];
}

function organizationActions(context) {
  const step = (name, actions) => ({
    kind: 'converge',
    name,
    policy: document(context, { actions }),
  });
  const actions = (second) => {
    const organization = declareSettings(
      {},
      context,
      (setting, held) => (second ? setting.changed(held, context) : setting.safe(held, context)),
      (setting) => !isProfile(setting),
    );
    return {
      ...organization.actions,
      variables: {
        [VARIABLE_NAME]: {
          value: second ? 'beta' : 'alpha',
          visibility: 'selected',
          repositories: [context.repo],
        },
      },
      ...(context.free
        ? {}
        : {
            runner_groups: {
              [TEST_NAME]: { visibility: 'selected', repositories: [context.repo] },
            },
          }),
    };
  };
  return [
    step('create', actions(false)),
    step('update', actions(true)),
    step('remove', {
      variables: { [VARIABLE_NAME]: { mode: 'absent' } },
      ...(context.free ? {} : { runner_groups: { [TEST_NAME]: { mode: 'absent' } } }),
    }),
  ];
}

/**
 * A role the test team was given keeps its access to the repository after its
 * own grant is removed, so the next plan has to block removing it. The entry
 * counts only once the run has applied the assignment named by `onceApplied`.
 */
function keptByRole(context) {
  if (!context.role) return [];
  return [
    {
      key: `access.teams.${TEST_NAME}`,
      code: 'conflict.state',
      onceApplied: `organization.roles.${context.role}.teams.${TEST_NAME}`,
    },
  ];
}

function removeSteps(context) {
  const repository = {
    repo: { topics: [] },
    access: { teams: { [TEST_NAME]: 'none' } },
    properties: { [TEST_NAME]: '' },
    labels: [{ name: TEST_NAME, mode: 'absent' }],
    milestones: [{ title: TEST_NAME, mode: 'absent' }],
    ...(hasEnvironments(context) ? { environments: [{ name: TEST_NAME, mode: 'absent' }] } : {}),
    actions: { variables: { [VARIABLE_NAME]: { mode: 'absent' } } },
  };
  const membership = {
    teams: {
      [TEST_NAME]: { membership: { maintainers: [context.actor], authoritative: true } },
    },
  };
  return [
    {
      kind: 'converge',
      name: 'remove from the repository',
      policy: document(context, membership, repository),
      expectBlockedAfter: keptByRole(context),
    },
    {
      kind: 'converge',
      name: 'remove from the organization',
      policy: document(context, {
        teams: { [TEST_NAME]: { mode: 'absent' } },
        properties: { [TEST_NAME]: { value_type: 'string', mode: 'absent' } },
      }),
    },
  ];
}

function restoreSteps(context) {
  const { settings, topics, retention, workflow } = context.repository;
  const organization = declareSettings({}, context, (_setting, held) => held);
  const repository = {
    features: { issues: settings.has_issues },
    merge: {
      delete_branch_on_merge: settings.delete_branch_on_merge,
      allow_update_branch: settings.allow_update_branch,
    },
    repo: {
      description: settings.description ?? '',
      homepage: settings.homepage ?? '',
      topics,
    },
    ...(retention || workflow
      ? {
          actions: {
            ...(retention ? { retention_days: retention.days } : {}),
            ...(workflow
              ? { workflow_permissions: { default: workflow.default_workflow_permissions } }
              : {}),
          },
        }
      : {}),
  };
  return [
    {
      kind: 'converge',
      name: 'original values',
      policy: document(context, organization, repository),
    },
  ];
}

/**
 * The phases in the order they run. Each step holds the policy it applies as a
 * configuration document. `expectBlocked` lists the key prefixes that may be
 * blocked, and `expectBlockedAfter` the changes that have to be blocked in the
 * plan that follows the apply.
 */
export const PHASES = [
  {
    id: 'create',
    steps: (context) => [{ kind: 'converge', name: 'create', policy: full(context, false) }],
  },
  {
    id: 'update',
    steps: (context) => [
      { kind: 'converge', name: 'change every value', policy: full(context, true) },
      {
        kind: 'converge',
        name: 'declare one key',
        policy: partial(context),
        survivors: survivors(context),
      },
    ],
  },
  { id: 'saved-plan', steps: savedSteps },
  { id: 'organization-actions', steps: organizationActions },
  { id: 'remove', steps: removeSteps },
  { id: 'restore', steps: restoreSteps },
].map((phase) => ({
  ...phase,
  steps: (context) =>
    phase.steps(context).map((step) => ({ ...step, expectBlocked: expectedBlocked(context) })),
}));
