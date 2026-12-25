import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blockedByPrerequisite,
  orderByDependency,
  withPrerequisites,
} from '../src/core/dependencies.js';
import { applyRepoChanges } from '../src/github/apply.js';
import type { Change } from '../src/types/index.js';

function planned(over: Partial<Change> & Pick<Change, 'key'>): Change {
  return {
    id: `owner/thing#${over.key}`,
    owner: 'owner',
    repo: 'thing',
    operation: 'update',
    risk: 'normal',
    prerequisites: [],
    from: null,
    to: null,
    ...over,
  };
}

const RENAME = 'owner/thing#default_branch.name';

test('a ruleset depends on a rename that is actually planned', () => {
  const changes = withPrerequisites([
    planned({ key: 'rulesets.protect' }),
    planned({ key: 'default_branch.name' }),
  ]);

  assert.deepEqual(changes[0]?.prerequisites, [RENAME]);
});

test('a ruleset depends on nothing when no rename is planned', () => {
  const changes = withPrerequisites([planned({ key: 'rulesets.protect' })]);
  assert.deepEqual(changes[0]?.prerequisites, []);
});

test('the rename does not depend on itself', () => {
  const changes = withPrerequisites([planned({ key: 'default_branch.name' })]);
  assert.deepEqual(changes[0]?.prerequisites, []);
});

test('a setting with no branch in it takes no dependency', () => {
  const changes = withPrerequisites([
    planned({ key: 'merge.allow_squash' }),
    planned({ key: 'default_branch.name' }),
  ]);
  assert.deepEqual(changes[0]?.prerequisites, []);
});

test('ordering puts a prerequisite before what needs it, whatever order it was planned in', () => {
  const ordered = orderByDependency(
    withPrerequisites([
      planned({ key: 'rulesets.protect' }),
      planned({ key: 'files.readme' }),
      planned({ key: 'default_branch.name' }),
    ]),
  );

  assert.equal(ordered[0]?.key, 'default_branch.name');
  assert.deepEqual(
    ordered.slice(1).map((change) => change.key),
    ['rulesets.protect', 'files.readme'],
    'everything else keeps the deterministic order planning gave it',
  );
});

test('ordering never drops a change, even if the edges were somehow circular', () => {
  const a = planned({ key: 'rulesets.a', prerequisites: ['owner/thing#rulesets.b'] });
  const b = planned({ key: 'rulesets.b', prerequisites: ['owner/thing#rulesets.a'] });

  assert.equal(orderByDependency([a, b]).length, 2);
});

test('a change is stopped when something it depends on failed', () => {
  const [ruleset] = withPrerequisites([
    planned({ key: 'rulesets.protect' }),
    planned({ key: 'default_branch.name' }),
  ]);

  const reason = blockedByPrerequisite(ruleset as Change, new Set([RENAME]));
  assert.match(String(reason), /targets branches by name and the default branch was not renamed/u);
});

test('a change is not stopped when its prerequisite succeeded', () => {
  const [ruleset] = withPrerequisites([
    planned({ key: 'rulesets.protect' }),
    planned({ key: 'default_branch.name' }),
  ]);

  assert.equal(blockedByPrerequisite(ruleset as Change, new Set()), undefined);
});

test('a failed rename stops the ruleset that was going to name the new branch', async () => {
  const routes: string[] = [];
  const octokit = {
    request: async (route: string) => {
      routes.push(route);
      if (route.includes('/rename')) throw new Error('branch is protected');
      return { data: {} };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  const changes = withPrerequisites([
    planned({
      key: 'default_branch.name',
      payload: { from: 'master', to: 'main' },
    }),
    planned({
      key: 'rulesets.protect',
      payload: { ruleset: { name: 'protect', target_branches: ['main'] } },
    }),
  ]);

  const results = await applyRepoChanges(octokit, 'owner', 'thing', changes);

  const ruleset = results.find((result) => result.key === 'rulesets.protect');
  assert.equal(ruleset?.outcome, 'blocked');
  assert.match(String(ruleset?.error), /not attempted/u);
  assert.ok(
    !routes.some((route) => route.includes('rulesets')),
    'nothing about the ruleset may reach the API once the rename failed',
  );
});

test('a successful rename lets the ruleset through', async () => {
  const routes: string[] = [];
  const octokit = {
    request: async (route: string) => {
      routes.push(route);
      return { data: {} };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  const changes = withPrerequisites([
    planned({ key: 'default_branch.name', payload: { from: 'master', to: 'main' } }),
    planned({
      key: 'rulesets.protect',
      payload: { ruleset: { name: 'protect', target_branches: ['main'] } },
    }),
  ]);

  const results = await applyRepoChanges(octokit, 'owner', 'thing', changes);

  assert.deepEqual(
    results.map((result) => result.outcome),
    ['applied', 'applied'],
  );
  assert.ok(routes.some((route) => route.includes('rulesets')));
});

const idOf = (key: string): string => `owner/thing#${key}`;

/** The prerequisites of one change among several planned together. */
function waitedFor(key: string, changes: Change[], unprotecting = new Set<string>()): string[] {
  const found = withPrerequisites(changes, undefined, unprotecting).find(
    (change) => change.key === key,
  );
  return found?.prerequisites ?? [];
}

const publication = planned({ key: 'repo.visibility', from: 'private', to: 'public' });

test('making a repository public waits for every change to what protects it', () => {
  const protections = [
    'rulesets.main',
    'branch_protection.main',
    'access.users.ana',
    'environments.production',
  ];
  const changes = [
    publication,
    ...protections.map((key) => planned({ key })),
    planned({ key: 'features.wiki' }),
  ];
  assert.deepEqual(waitedFor('repo.visibility', changes), protections.map(idOf));
});

test('publishing waits neither for a blocked protection nor for what protects nothing', () => {
  const changes = [
    publication,
    planned({ key: 'rulesets.main', blocked: 'only on a public repository' }),
    planned({ key: 'environments.production.secrets.TOKEN' }),
  ];
  const unprotecting = new Set([idOf('environments.production.secrets.TOKEN')]);
  assert.deepEqual(waitedFor('repo.visibility', changes, unprotecting), []);
});

test('making a repository private waits for nothing', () => {
  const changes = [
    planned({ key: 'repo.visibility', from: 'public', to: 'private' }),
    planned({ key: 'rulesets.main' }),
  ];
  assert.deepEqual(waitedFor('repo.visibility', changes), []);
});

for (const [key, to] of [
  ['security.secret_scanning', true],
  ['security.secret_scanning_push_protection', true],
  ['security.private_vulnerability_reporting', true],
  ['security.code_scanning_default_setup', true],
  ['security.secret_scanning_ai_detection', true],
  ['security.code_scanning.query_suite', 'extended'],
  ['security.secret_scanning_bypass_reviewers', 'team security'],
  ['pages', 'a site'],
  ['pages.domain', 'example.com'],
  ['actions.fork_pull_requests.approval', 'first_time_contributors'],
] as const) {
  test(`${key} waits for the repository to be made public`, () => {
    const changes = [publication, planned({ key, to })];
    assert.deepEqual(waitedFor(key, changes), [idOf('repo.visibility')]);
  });
}

test('what a private repository takes does not wait for the publication', () => {
  for (const change of [
    planned({ key: 'security.secret_scanning', to: false }),
    planned({ key: 'pages', to: null }),
    planned({ key: 'actions.selected_actions.verified_allowed', to: true }),
    planned({ key: 'features.wiki', to: true }),
  ]) {
    assert.deepEqual(waitedFor(change.key, [publication, change]), [], change.key);
  }
});

test('the selection of actions waits with its patterns for the publication', () => {
  const changes = [
    publication,
    planned({ key: 'actions.selected_actions.patterns', to: 'owner/*' }),
    planned({ key: 'actions.selected_actions.verified_allowed', to: true }),
  ];
  assert.deepEqual(waitedFor('actions.selected_actions.verified_allowed', changes), [
    idOf('repo.visibility'),
  ]);
});

test('nothing waits for a publication that is blocked', () => {
  const changes = [
    planned({ key: 'repo.visibility', to: 'public', blocked: 'not allowed' }),
    planned({ key: 'security.secret_scanning', to: true }),
  ];
  assert.deepEqual(waitedFor('security.secret_scanning', changes), []);
});

test('a publication and what waits for it say why they were not attempted', () => {
  const failed = new Set([idOf('rulesets.main')]);
  const published = { ...publication, prerequisites: [idOf('rulesets.main')] };
  assert.match(String(blockedByPrerequisite(published, failed)), /public without a protection/u);
  const site = planned({ key: 'pages', prerequisites: [idOf('repo.visibility')] });
  assert.match(
    String(blockedByPrerequisite(site, new Set([idOf('repo.visibility')]))),
    /this one was not made public/u,
  );
});
