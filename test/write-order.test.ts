/**
 * The order one repository is written in, and the order its outcomes are
 * reported in, held to a plan that touches every family.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Octokit } from '@octokit/rest';
import { withPrerequisites } from '../src/core/dependencies.js';
import { applyRepoChanges } from '../src/github/apply.js';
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
  change('files.LICENSE', 'seed', { file: { path: 'LICENSE', from: 'package.json' } }),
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
  'default_branch.name',
  'ensure_branches.develop',
  'access.users.dana',
  'access.teams.core',
  'labels.bug',
  'milestones.one',
  'properties.tier',
  'properties.kind',
  'environments.live',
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
