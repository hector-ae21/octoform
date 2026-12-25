import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executeChanges, outcomeStatus } from '../src/commands/execute.js';
import { applyRepoChanges } from '../src/github/apply.js';
import type { Change } from '../src/types/index.js';

function fakeOctokit() {
  const calls: Array<{ route: string; params: Record<string, unknown> }> = [];
  return {
    calls,
    octokit: {
      request: async (route: string, params: Record<string, unknown>) => {
        calls.push({ route, params });
        return { data: {} };
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
  };
}

function planned(key: string, over: Partial<Change> = {}): Change {
  const repo = 'repo' in over ? over.repo : 'thing';
  return {
    id: `owner${repo ? `/${repo}` : ''}#${key}`,
    owner: 'owner',
    ...(repo ? { repo } : {}),
    key,
    operation: 'update',
    risk: 'normal',
    prerequisites: [],
    from: null,
    to: true,
    ...over,
  };
}

test('every planned change ends with exactly one outcome', async () => {
  const { octokit } = fakeOctokit();
  const changes = [
    planned('organization.unheard_of', { repo: undefined }),
    planned('features.wiki'),
    planned('unheard.of'),
  ];

  const results = await executeChanges(octokit, 'owner', changes, { concurrency: 1 });

  assert.deepEqual(results.map((result) => result.id).sort(), changes.map((c) => c.id).sort());
  const outcomes = Object.fromEntries(results.map((result) => [result.key, result]));
  assert.equal(outcomes['features.wiki']?.outcome, 'applied');
  for (const key of ['organization.unheard_of', 'unheard.of']) {
    assert.equal(outcomes[key]?.outcome, 'failed');
    assert.match(outcomes[key]?.error ?? '', /no outcome/);
  }
});

test('a repository that throws fails its own changes and no others', async () => {
  const { octokit } = fakeOctokit();
  const changes = [
    planned('features.wiki', { repo: 'broken', prerequisites: undefined as unknown as string[] }),
    planned('features.wiki'),
  ];

  const results = await executeChanges(octokit, 'owner', changes, { concurrency: 2 });

  assert.deepEqual(
    results.map((result) => [result.repo, result.outcome]),
    [
      ['broken', 'failed'],
      ['thing', 'applied'],
    ],
  );
});

test('blocked outcomes count as blocked, and failures outrank them', () => {
  const result = (outcome: 'applied' | 'failed' | 'blocked') => ({ ...planned('a'), outcome });
  assert.equal(outcomeStatus([result('applied')], 0), 0);
  assert.equal(outcomeStatus([result('applied')], 1), 4);
  assert.equal(outcomeStatus([result('blocked')], 0), 4);
  assert.equal(outcomeStatus([result('applied'), result('blocked')], 0), 4);
  assert.equal(outcomeStatus([result('blocked'), result('failed')], 1), 5);
});

const ruleset = {
  name: 'main',
  target_branches: ['main'],
  bypass: [{ teams: ['reviewers'] }],
};

function rulesetChange(context: unknown): Change {
  return planned('rulesets.main', { payload: { ruleset, context } });
}

for (const [name, resolution] of [
  ['a plain record', { 'team:reviewers': 7 }],
  ['a Map', new Map([['team:reviewers', 7]])],
] as const) {
  test(`a ruleset is applied with its names resolved from ${name}`, async () => {
    const { octokit, calls } = fakeOctokit();
    const [result] = await applyRepoChanges(octokit, 'owner', 'thing', [
      rulesetChange({ resolution, repository: 'owner/thing' }),
    ]);
    assert.equal(result?.outcome, 'applied');
    assert.deepEqual(calls[0]?.params.bypass_actors, [
      { actor_type: 'Team', actor_id: 7, bypass_mode: 'always' },
    ]);
  });
}

for (const [name, context] of [
  ['missing', { resolution: {}, repository: 'owner/thing' }],
  ['unreadable', { resolution: { 'team:reviewers': '(unreadable)' }, repository: 'owner/thing' }],
  ['not there at all', undefined],
] as const) {
  test(`a ruleset whose name is ${name} is failed without sending anything`, async () => {
    const { octokit, calls } = fakeOctokit();
    const [result] = await applyRepoChanges(octokit, 'owner', 'thing', [rulesetChange(context)]);
    assert.equal(result?.outcome, 'failed');
    assert.match(result?.error ?? '', /team "reviewers"/);
    assert.deepEqual(calls, []);
  });
}
