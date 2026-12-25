/**
 * The order a repository and an organization are written in, and the order their
 * outcomes are reported in, held to plans that touch every family.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import type { Octokit } from '@octokit/rest';
import { withPrerequisites } from '../src/core/dependencies.js';
import { applyOrganizationChanges, applyRepoChanges } from '../src/github/apply.js';
import type { Change } from '../src/types/index.js';

const change = (key: string, to: unknown, payload?: unknown): Change => ({
  id: `acme/thing#${key}`,
  owner: 'acme',
  repo: 'thing',
  key,
  operation: 'update',
  risk: 'normal',
  prerequisites: [],
  from: null,
  to,
  ...(payload === undefined ? {} : { payload }),
});

/** One change for every way a repository is written, settings first. */
const changes = (archived: boolean): Change[] => [
  change('features.issues', true),
  change('features.discussions', true, { repositoryId: 'R_1' }),
  change('merge.allow_squash', true),
  change('security.secret_scanning', true),
  change('security.immutable_releases', true),
  change('security.code_scanning_default_setup', true),
  change('security.vulnerability_alerts', true),
  change('repo.archived', archived),
  change('repo.topics', ['one']),
  change('repo.description', 'words'),
  change('repo.name', 'renamed'),
  change('default_branch.name', 'main', { from: 'master', to: 'main' }),
  change('actions.allowed_actions', 'selected', {
    path: '/repos/{owner}/{repo}/actions/permissions',
    field: 'allowed_actions',
    keep: { enabled: true },
  }),
  change('actions.selected_actions.verified', true, {
    path: '/repos/{owner}/{repo}/actions/permissions/selected-actions',
    field: 'verified_allowed',
    keep: {},
  }),
  change('actions.variables.REGION', 'eu', {
    path: '/repos/{owner}/{repo}/actions/variables/{name}',
    variable: 'REGION',
  }),
  change('ensure_branches.develop', 'branch', { branch: 'develop', from: 'main' }),
  change('branch_protection.main', 'x', { protection: { branch: 'main' } }),
  change('rulesets.protect', 'x', { ruleset: { name: 'protect', target_branches: ['main'] } }),
  change('access.users.dana', 'write', { login: 'dana', level: 'write' }),
  change('access.teams.core', 'write', { slug: 'core', level: 'write' }),
  change('labels.bug', 'bug', { label: { name: 'bug' } }),
  change('milestones.one', 'one', { milestone: { title: 'one' } }),
  change('properties.tier', 'gold', { property: 'tier', value: 'gold' }),
  change('properties.kind', 'docs', { property: 'kind', value: 'docs' }),
  change('environments.live', 'x', { environment: { name: 'live', reviewers: ['dana'] } }),
  change('environments.live.branches.main', 'main', {
    on: 'live',
    pattern: { type: 'branch', name: 'main' },
  }),
  change('environments.live.protection_apps.gate', 'gate', {
    on: 'live',
    app: { slug: 'gate', id: 3 },
  }),
  change('environments.live.variables.REGION', 'eu', { on: 'live', variable: 'REGION' }),
  change('files.LICENSE', 'seed', {
    file: { path: 'LICENSE', from: 'package.json' },
    sha256: createHash('sha256').update(readFileSync('package.json')).digest('hex'),
  }),
];

async function run(planned: Change[], failing?: string) {
  const sent: string[] = [];
  const answer = async (route: string, params: Record<string, unknown> = {}) => {
    const repo = typeof params.repo === 'string' ? ` ${params.repo}` : '';
    const archived = typeof params.archived === 'boolean' ? ` archived=${params.archived}` : '';
    const line = `${route}${repo}${archived}`;
    sent.push(line);
    if (failing !== undefined && line.startsWith(failing)) throw new Error('refused');
    return { data: { id: 1, object: { sha: 'abc' } } };
  };
  const octokit = {
    request: answer,
    graphql: async () => {
      sent.push('GRAPHQL');
      return { updateRepository: { repository: { id: 'R_1' } } };
    },
  } as unknown as Octokit;
  const results = await applyRepoChanges(octokit, 'acme', 'thing', withPrerequisites(planned));
  return { sent, outcomes: results.map((result) => `${result.key} ${result.outcome}`) };
}

const SENT = [
  'PATCH /repos/{owner}/{repo} thing archived=false',
  'PATCH /repos/{owner}/{repo} thing',
  'GRAPHQL',
  'PUT /repos/{owner}/{repo}/topics renamed',
  'PUT /repos/{owner}/{repo}/vulnerability-alerts renamed',
  'PUT /repos/{owner}/{repo}/immutable-releases renamed',
  'PATCH /repos/{owner}/{repo}/code-scanning/default-setup renamed',
  'PUT /repos/{owner}/{repo}/actions/permissions renamed',
  'PUT /repos/{owner}/{repo}/actions/permissions/selected-actions renamed',
  'PATCH /repos/{owner}/{repo}/actions/variables/{name} renamed',
  'POST /repos/{owner}/{repo}/branches/{branch}/rename renamed',
  'GET /repos/{owner}/{repo}/git/ref/{ref} renamed',
  'POST /repos/{owner}/{repo}/git/refs renamed',
  'PUT /repos/{owner}/{repo}/collaborators/{username} renamed',
  'PUT /orgs/{org}/teams/{team_slug}/repos/{owner}/{repo} renamed',
  'POST /repos/{owner}/{repo}/labels renamed',
  'POST /repos/{owner}/{repo}/milestones renamed',
  'PATCH /repos/{owner}/{repo}/properties/values renamed',
  'GET /users/{username}',
  'PUT /repos/{owner}/{repo}/environments/{environment_name} renamed',
  'POST /repos/{owner}/{repo}/environments/{environment_name}/deployment-branch-policies renamed',
  'POST /repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules renamed',
  'PATCH /repos/{owner}/{repo}/environments/{environment_name}/variables/{name} renamed',
  'PUT /repos/{owner}/{repo}/branches/{branch}/protection renamed',
  'POST /repos/{owner}/{repo}/rulesets renamed',
  'PUT /repos/{owner}/{repo}/contents/{path} renamed',
];

const SETTINGS = [
  'features.issues',
  'merge.allow_squash',
  'security.secret_scanning',
  'repo.description',
  'repo.name',
  'features.discussions',
  'repo.topics',
  'security.vulnerability_alerts',
  'security.immutable_releases',
  'security.code_scanning_default_setup',
];

const REST = [
  'actions.allowed_actions',
  'actions.selected_actions.verified',
  'actions.variables.REGION',
  'default_branch.name',
  'ensure_branches.develop',
  'access.users.dana',
  'access.teams.core',
  'labels.bug',
  'milestones.one',
  'properties.tier',
  'properties.kind',
  'environments.live',
  'environments.live.branches.main',
  'environments.live.protection_apps.gate',
  'environments.live.variables.REGION',
  'branch_protection.main',
  'rulesets.protect',
  'files.LICENSE',
];

const applied = (keys: string[]) => keys.map((key) => `${key} applied`);

/** The settings come first; every other family in whichever order it was planned. */
const shuffled = (planned: Change[]): Change[] => {
  const at = planned.findIndex((held) => held.key === 'default_branch.name');
  const families = planned.slice(at);
  const last = ['branch_protection.', 'rulesets.', 'files.'];
  const moved = families.filter((held) => last.some((prefix) => held.key.startsWith(prefix)));
  return [...planned.slice(0, at), ...families.filter((held) => !moved.includes(held)), ...moved];
};

describe('the write order of a repository', () => {
  for (const [spelling, arrange] of [
    ['as settings are planned', (planned: Change[]) => planned],
    ['with protection planned last', shuffled],
  ] as const) {
    test(`is unarchive first and everything else after, ${spelling}`, async () => {
      const result = await run(arrange(changes(false)));

      assert.deepEqual(result.sent, SENT);
      assert.deepEqual(result.outcomes, applied(['repo.archived', ...SETTINGS, ...REST]));
    });

    test(`is archive last, ${spelling}`, async () => {
      const result = await run(arrange(changes(true)));

      assert.deepEqual(result.sent, [
        ...SENT.slice(1),
        'PATCH /repos/{owner}/{repo} renamed archived=true',
      ]);
      assert.deepEqual(result.outcomes, applied([...SETTINGS, ...REST, 'repo.archived']));
    });
  }

  test('sends nothing else when the repository cannot be unarchived', async () => {
    const result = await run(changes(false), 'PATCH /repos/{owner}/{repo} thing archived=false');

    assert.deepEqual(result.sent, ['PATCH /repos/{owner}/{repo} thing archived=false']);
    assert.deepEqual(result.outcomes, [
      'repo.archived failed',
      ...[...SETTINGS, ...REST].map((key) => `${key} blocked`),
    ]);
  });

  test('keeps the place of what a failed branch rename stops', async () => {
    const result = await run(changes(false), 'POST /repos/{owner}/{repo}/branches/{branch}/rename');

    assert.deepEqual(
      result.outcomes.filter((outcome) => !outcome.endsWith('applied')),
      [
        'default_branch.name failed',
        'ensure_branches.develop blocked',
        'rulesets.protect blocked',
        'files.LICENSE blocked',
      ],
    );
    assert.deepEqual(
      result.outcomes.map((outcome) => outcome.split(' ')[0]),
      ['repo.archived', ...SETTINGS, ...REST],
    );
  });

  test('does not archive over a change that failed', async () => {
    const result = await run(changes(true), 'POST /repos/{owner}/{repo}/labels');

    assert.equal(result.outcomes.at(-1), 'repo.archived blocked');
    assert.ok(!result.sent.some((line) => line.includes('archived=true')));
  });
});

const organizationChange = (
  key: string,
  payload?: unknown,
  extra: Partial<Change> = {},
): Change => ({
  id: `acme#organization.${key}`,
  owner: 'acme',
  key: `organization.${key}`,
  operation: 'update',
  risk: 'normal',
  prerequisites: [],
  from: null,
  to: key,
  ...(payload === undefined ? {} : { payload }),
  ...extra,
});

const waits = (...keys: string[]): Partial<Change> => ({
  prerequisites: keys.map((key) => `acme#organization.${key}`),
});

/** One change for every way an organization is written, in the order a plan lists them. */
const ORGANIZATION: Change[] = [
  organizationChange('profile.name'),
  organizationChange('members.base_permission'),
  organizationChange('properties.tier', { property: 'tier', body: { value_type: 'string' } }),
  organizationChange('properties.old', { property: 'old', remove: true }),
  organizationChange(
    'teams.child',
    { team: 'child', body: { name: 'child' } },
    { operation: 'create', ...waits('teams.parent') },
  ),
  organizationChange(
    'membership.child.dana',
    { team: 'child', login: 'dana', role: 'member' },
    waits('teams.child'),
  ),
  organizationChange('membership.core.eli', { team: 'core', login: 'eli', remove: true }),
  organizationChange('teams.core', { team: 'core', body: { privacy: 'closed' } }),
  organizationChange(
    'teams.parent',
    { team: 'parent', body: { name: 'parent' } },
    { operation: 'create' },
  ),
  organizationChange(
    'membership.parent.finn',
    { team: 'parent', login: 'finn', role: 'member' },
    waits('teams.parent'),
  ),
  organizationChange('teams.gone', { team: 'gone', remove: true }),
  organizationChange('roles.auditor.users.dana', { role: 4, kind: 'users', name: 'dana' }),
  organizationChange(
    'roles.auditor.teams.parent',
    { role: 4, kind: 'teams', name: 'parent' },
    waits('teams.parent'),
  ),
  organizationChange('roles.auditor.teams.old', {
    role: 4,
    kind: 'teams',
    name: 'old',
    remove: true,
  }),
  organizationChange('rulesets.new', { ruleset: { name: 'new', target_branches: ['main'] } }),
  organizationChange('rulesets.kept', {
    ruleset: { name: 'kept', target_branches: ['main'] },
    id: 9,
  }),
];

async function runOrganization(failing?: string) {
  const sent: string[] = [];
  const answer = async (route: string, params: Record<string, unknown> = {}) => {
    const named = ['custom_property_name', 'name', 'team_slug', 'username', 'ruleset_id']
      .flatMap((field) => (params[field] === undefined ? [] : [String(params[field])]))
      .join(' ');
    const line = `${route} ${named}`.trim();
    sent.push(line);
    if (failing !== undefined && line.startsWith(failing)) throw new Error('refused');
    return { data: {} };
  };
  const octokit = { request: answer } as unknown as Octokit;
  const results = await applyOrganizationChanges(octokit, 'acme', ORGANIZATION);
  return {
    sent,
    outcomes: results.map(
      (result) => `${result.key.slice('organization.'.length)} ${result.outcome}`,
    ),
  };
}

const ORGANIZATION_SENT = [
  'PATCH /orgs/{org} profile.name',
  'PUT /orgs/{org}/properties/schema/{custom_property_name} tier',
  'DELETE /orgs/{org}/properties/schema/{custom_property_name} old',
  'DELETE /orgs/{org}/teams/{team_slug}/memberships/{username} core eli',
  'PATCH /orgs/{org}/teams/{team_slug} core',
  'POST /orgs/{org}/teams parent',
  'POST /orgs/{org}/teams child',
  'PUT /orgs/{org}/teams/{team_slug}/memberships/{username} child dana',
  'PUT /orgs/{org}/teams/{team_slug}/memberships/{username} parent finn',
  'DELETE /orgs/{org}/teams/{team_slug} gone',
  'PUT /orgs/{org}/organization-roles/users/{username}/{role_id} dana',
  'PUT /orgs/{org}/organization-roles/teams/{team_slug}/{role_id} parent',
  'DELETE /orgs/{org}/organization-roles/teams/{team_slug}/{role_id} old',
  'POST /orgs/{org}/rulesets new',
  'PUT /orgs/{org}/rulesets/{ruleset_id} kept 9',
];

const ORGANIZATION_OUTCOMES = [
  'profile.name',
  'members.base_permission',
  'properties.tier',
  'properties.old',
  'membership.core.eli',
  'teams.core',
  'teams.parent',
  'teams.child',
  'membership.child.dana',
  'membership.parent.finn',
  'teams.gone',
  'roles.auditor.users.dana',
  'roles.auditor.teams.parent',
  'roles.auditor.teams.old',
  'rulesets.new',
  'rulesets.kept',
];

describe('the write order of an organization', () => {
  test('is settings, definitions, teams and people, roles, then rulesets', async () => {
    const result = await runOrganization();

    assert.deepEqual(result.sent, ORGANIZATION_SENT);
    assert.deepEqual(
      result.outcomes.map((outcome) => outcome.split(' ')[0]),
      ORGANIZATION_OUTCOMES,
    );
  });

  test('keeps the place of what a failed team stops', async () => {
    const result = await runOrganization('POST /orgs/{org}/teams parent');

    assert.deepEqual(
      result.outcomes.filter((outcome) => !outcome.endsWith('applied')),
      [
        'teams.parent failed',
        'teams.child blocked',
        'membership.child.dana blocked',
        'membership.parent.finn blocked',
        'roles.auditor.teams.parent blocked',
      ],
    );
    assert.deepEqual(
      result.outcomes.map((outcome) => outcome.split(' ')[0]),
      ORGANIZATION_OUTCOMES,
    );
  });

  test('fails every setting together and carries on', async () => {
    const result = await runOrganization('PATCH /orgs/{org}');

    assert.deepEqual(result.outcomes.slice(0, 3), [
      'profile.name failed',
      'members.base_permission failed',
      'properties.tier applied',
    ]);
  });
});
