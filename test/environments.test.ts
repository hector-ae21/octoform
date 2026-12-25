/** Repository environments: what is planned, refused, blocked and sent. */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { Octokit } from '@octokit/rest';
import { loadConfig } from '../src/config/resolve.js';
import { planRepo } from '../src/core/plan.js';
import { applyRepoChanges } from '../src/github/apply.js';
import { observeResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import type {
  Change,
  EnvironmentPolicy,
  ExistingEnvironment,
  PlanOptions,
  RepoStructure,
} from '../src/types/index.js';
import { UNREADABLE } from '../src/config/sentinels.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';
import { OPTIONS, REPOSITORY, stubClient } from './support/resource-stubs.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-environments-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let files = 0;

function load(yaml: string): ReturnType<typeof loadConfig> {
  const path = join(dir, `${files++}.yml`);
  writeFileSync(path, yaml, 'utf8');
  return loadConfig(path);
}

const planned = (
  environments: EnvironmentPolicy[],
  structure: RepoStructure,
  over: Partial<PlanOptions> = {},
): Change[] =>
  planRepo('acme', { ...REPOSITORY, structure }, { environments }, { ...OPTIONS, ...over });

const open = { wait_timer: 0, prevent_self_review: false, deployment_branch_policy: null };
const custom = {
  ...open,
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
};

const stored = (over: Partial<ExistingEnvironment> = {}): RepoStructure => ({
  environments: [{ name: 'live', reviewers: [], protection: open, ...over }],
});

const keys = (changes: Change[]): string[] => changes.map((change) => change.key);

describe('planning environments', () => {
  test('keeps the reviewers of an environment that declares none, and removes on an empty list', () => {
    const state = stored({ reviewers: ['dana'] });

    assert.deepEqual(planned([{ name: 'live' }], state), []);
    const [removed] = planned([{ name: 'live', reviewers: [] }], state);
    assert.equal(removed?.to, 'no required reviewers');
    assert.equal(removed?.risk, 'destructive');
  });

  test('keeps the team reviewers unless they are written', () => {
    const state = stored({
      reviewers: ['dana'],
      team_reviewers: ['core'],
      reviewer_ids: { 'user:dana': 1, 'team:core': 2 },
    });

    const [change] = planned([{ name: 'live', reviewers: ['dana'], wait_minutes: 5 }], state);

    assert.deepEqual(change?.payload, {
      environment: {
        name: 'live',
        reviewers: ['dana'],
        team_reviewers: ['core'],
        wait_minutes: 5,
      },
      reviewer_ids: { 'user:dana': 1, 'team:core': 2 },
      keep: open,
    });
  });

  test('blocks more than six reviewers counting the kept ones', () => {
    const state = stored({ team_reviewers: ['a', 'b', 'c'] });

    const [change] = planned([{ name: 'live', reviewers: ['1', '2', '3', '4'] }], state);

    assert.match(change?.blocked ?? '', /more than six reviewers/);
  });

  test('blocks team reviewers on a personal account', () => {
    const [change] = planned([{ name: 'live', team_reviewers: ['core'] }], stored(), {
      ownerKind: 'user',
    });

    assert.equal(change?.blocked, 'team reviewers need an organization');
  });

  test('blocks an environment with an unresolved reviewer, and what waits for it', () => {
    const changes = planned([{ name: 'new', reviewers: ['ghost'], variables: { A: 'x' } }], {
      environments: [],
      environmentReferences: {
        users: { ghost: { problem: 'cannot resolve reviewer "ghost"' } },
        teams: {},
        apps: {},
      },
    });

    assert.deepEqual(
      changes.map((change) => [change.key, change.blocked]),
      [
        ['environments.new', 'cannot resolve reviewer "ghost"'],
        ['environments.new.variables.A', 'waits for the environment, which is blocked'],
      ],
    );
  });

  test('describes only what is written when the environment cannot be read', () => {
    const unread = planned([{ name: 'live', wait_minutes: 5 }], {});
    const hidden = planned([{ name: 'live', wait_minutes: 5 }], stored({ reviewers: UNREADABLE }));

    assert.equal(unread[0]?.to, 'wait_minutes: 5');
    assert.equal(hidden[0]?.to, 'wait_minutes: 5');
  });

  test('makes what an environment holds wait for it', () => {
    const changes = planned([{ name: 'new', variables: { A: 'x' } }], { environments: [] });

    assert.deepEqual(changes[1]?.prerequisites, ['acme/thing#environments.new']);
  });

  test('matches a name without case', () => {
    assert.deepEqual(planned([{ name: 'LIVE', reviewers: [] }], stored()), []);
  });

  test('lists branch and tag patterns completely', () => {
    const changes = planned(
      [{ name: 'live', deploy_from: { branches: ['main', 'v1'] } }],
      stored({
        protection: custom,
        patterns: [
          { id: 1, name: 'main', type: 'branch' },
          { id: 2, name: 'v1', type: 'tag' },
        ],
      }),
    );

    assert.deepEqual(keys(changes), ['environments.live.branches.v1', 'environments.live.tags.v1']);
    assert.deepEqual(
      changes.map((change) => change.operation),
      ['create', 'delete'],
    );
  });

  test('rates opening a pattern list to any as destructive', () => {
    const [change] = planned(
      [{ name: 'live', deploy_from: 'any' }],
      stored({ protection: custom }),
    );

    assert.equal(change?.risk, 'destructive');
  });

  test('says that removing an environment removes its secrets and variables', () => {
    const [change] = planned([{ name: 'live', mode: 'absent' }], stored());

    assert.equal(change?.operation, 'delete');
    assert.equal(change?.risk, 'destructive');
    assert.match(change?.warning ?? '', /secrets and variables/);
    assert.deepEqual(planned([{ name: 'gone', mode: 'absent' }], stored()), []);
  });

  test('blocks an App that cannot guard the environment', () => {
    const [change] = planned(
      [{ name: 'live', protection_apps: ['gate'] }],
      stored({ protection_apps: [], available_apps: [{ id: 1, slug: 'other' }] }),
    );

    assert.match(change?.blocked ?? '', /no App by the slug "gate"/);
  });
});

describe('opening an environment to every branch', () => {
  for (const [held, deployment_branch_policy] of [
    ['protected branches', { protected_branches: true, custom_branch_policies: false }],
    ['patterns', custom.deployment_branch_policy],
  ] as const) {
    test(`is destructive from ${held}`, () => {
      const [change] = planned(
        [{ name: 'live', deploy_from: 'any' }],
        stored({ protection: { ...open, deployment_branch_policy } }),
      );

      assert.equal(change?.risk, 'destructive');
    });
  }
});

describe('loading environments', () => {
  const file = (environment: string): string =>
    `owner: acme\ndefaults:\n  environments:\n    - { name: live, ${environment} }\n`;

  for (const [written, message] of [
    ['reviewers: [a, b, c, d], team_reviewers: [e, f, g]', /more than six reviewers/],
    ['wait_minutes: 43201', /whole number from 0 to 43200/],
    ['deploy_from: everything', /must be one of any, protected_branches/],
    ['deploy_from: {}', /lists nothing/],
    ['deploy_from: { branches: [main, main] }', /twice/],
    ['variables: { GITHUB_X: y }', /not a variable name/],
    ['protection_apps: [Gate, gate]', /one name to GitHub/],
  ] as const) {
    test(`refuses ${written}`, () => {
      assert.throws(() => load(file(written)), message);
    });
  }
});

describe('writing environments', () => {
  test('encodes a name in the route', async () => {
    const urls: string[] = [];
    const octokit = new Octokit({
      request: {
        fetch: async (url: string) => {
          urls.push(new URL(url).pathname);
          return new Response('{}', { headers: { 'content-type': 'application/json' } });
        },
      },
    });

    await applyRepoChanges(
      octokit,
      'acme',
      'thing',
      planned([{ name: 'build/linux x' }], { environments: [] }),
    );

    assert.deepEqual(urls, ['/repos/acme/thing/environments/build%2Flinux%20x']);
  });

  test('looks an App up once its environment exists, and blocks an unknown one', async () => {
    const environments: EnvironmentPolicy[] = [{ name: 'new', protection_apps: ['gate'] }];
    const changes = planned(environments, { environments: [] });
    const client = stubClient({
      'GET /repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules/apps':
        [],
    });

    const results = await applyRepoChanges(client.octokit, 'acme', 'thing', changes);

    assert.deepEqual(
      results.map((result) => result.outcome),
      ['applied', 'blocked'],
    );
    assert.match(results[1]?.error ?? '', /no App by the slug "gate"/);
  });

  test('asks about a reviewer only when the environment does not hold it', async () => {
    const client = stubClient({
      'GET /repos/{owner}/{repo}/environments': [
        {
          name: 'live',
          protection_rules: [
            {
              type: 'required_reviewers',
              reviewers: [{ type: 'User', reviewer: { id: 1, login: 'Dana' } }],
            },
          ],
          deployment_branch_policy: null,
        },
      ],
      'GET /users/{username}': null,
    });

    const held = await observeResources(
      RESOURCES,
      'repository',
      { environments: [{ name: 'live', reviewers: ['dana', 'ghost'] }] },
      { octokit: client.octokit, owner: 'acme', repo: REPOSITORY },
    );

    assert.equal(client.calls.filter((call) => call.route === 'GET /users/{username}').length, 1);
    assert.match(JSON.stringify(held), /there is no GitHub user by that login/);
  });
});

const owner = (repos: Record<string, Partial<FakeRepository>>): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: Object.fromEntries(
    Object.entries(repos).map(([name, over]) => [
      name,
      { settings: {}, properties: {}, rulesets: [], ...over },
    ]),
  ),
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
});

describe('environments through the CLI', () => {
  const config = `owner: acme
defaults:
  environments:
    - name: live
      wait_minutes: 5
      deploy_from: { branches: [main] }
      variables: { REGION: eu }
`;

  test('applies a saved plan and then plans nothing', async () => {
    const target = fixture(config, { acme: owner({ api: {} }) });

    await target.run(['plan', '--out', 'plan.json']);
    const applied = await target.run(['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.equal(applied.writes.length, 3);
    const again = await target.run(['apply', '--yes']);
    assert.deepEqual(again.writes, []);
  });

  test('reports a protection rule GitHub refuses, and leaves what waits for it', async () => {
    const target = fixture(config, { acme: owner({ api: {} }) });
    target.edit((state) => {
      state.failures['PUT /repos/acme/api/environments/live'] = 422;
    });

    const applied = await target.run(['apply', '--yes']);

    assert.notEqual(applied.status, 0);
    assert.equal(applied.writes.length, 1);
    assert.match(applied.stdout, /422/);
  });
});

describe('preventing self review without reviewers', () => {
  test('creates a new environment as written', () => {
    const [change] = planned([{ name: 'live', prevent_self_review: true }], { environments: [] });

    assert.equal(change?.blocked, undefined);
    assert.equal(change?.warning, undefined);
    assert.match(String(change?.to), /prevent_self_review: true/);
  });

  test('is no difference on an environment without reviewers', () => {
    assert.deepEqual(planned([{ name: 'live', prevent_self_review: true }], stored()), []);
  });

  test('is still written in a change planned anyway', () => {
    for (const [declared, state] of [
      [{ wait_minutes: 5 }, stored()],
      [{ reviewers: [] as string[] }, stored({ reviewers: ['dana'] })],
    ] as const) {
      const [change] = planned(
        [{ name: 'live', prevent_self_review: true, ...structuredClone(declared) }],
        state,
      );

      assert.equal(change?.blocked, undefined);
      assert.match(String(change?.to), /prevent_self_review: true/);
    }
  });
});
