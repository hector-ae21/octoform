/** `init` writes a configuration whose plan is empty, and only reads GitHub to do it. */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { parse } from 'yaml';
import type { InitResult, PlanOutput } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository, FakeRequest } from './support/fake-github.js';
import { SCENARIOS } from './support/golden-scenarios.js';
import type { Scenario } from './support/golden-scenarios.js';

const OUT = 'generated.yml';

interface Generated {
  version: number;
  owners: Record<
    string,
    {
      organization?: Record<string, unknown>;
      defaults?: Record<string, Record<string, unknown>>;
      repos?: Record<string, Record<string, unknown>>;
    }
  >;
}

const isRead = (request: FakeRequest): boolean =>
  request.method === 'GET' ||
  (request.path === '/graphql' && /^\s*query\b/.test((request.body as { query: string }).query));

function repository(over: Partial<FakeRepository> = {}): FakeRepository {
  return { properties: {}, rulesets: [], ...over, settings: { ...over.settings } };
}

function account(
  kind: 'org' | 'user',
  repos: Record<string, FakeRepository>,
  over: Partial<FakeOwner> = {},
): FakeOwner {
  return {
    id: 11,
    kind,
    settings: {},
    repos,
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...over,
  };
}

/** A fake GitHub beside a configuration that cannot be read, which `init` must not load. */
function world(owners: Record<string, FakeOwner>): Fixture {
  return fixture('not: [read', owners);
}

const text = (target: Fixture): string => readFileSync(join(target.dir, OUT), 'utf8');
const written = (target: Fixture): Generated => parse(text(target)) as Generated;

async function init(target: Fixture, owner: string, ...more: string[]): Promise<CliRun> {
  return target.run(['init', '--owner', owner, '--out', OUT, '--format', 'json', ...more]);
}

const resultOf = (run: CliRun): InitResult =>
  (JSON.parse(run.stdout) as { result: InitResult }).result;

async function assertEmptyPlan(target: Fixture, unread: number): Promise<void> {
  const run = await target.run(['plan', '--config', OUT, '--format', 'json']);
  const printed = JSON.parse(run.stdout) as { owners: Array<{ result: PlanOutput }> };
  const { changes, blocked, errors } = printed.owners[0]!.result;
  assert.deepEqual(changes, []);
  assert.deepEqual(blocked, []);
  assert.equal(errors.length, unread);
}

function prepared(scenario: Scenario): Fixture {
  const target = fixture(scenario.config, structuredClone(scenario.owners));
  for (const [name, content] of Object.entries(scenario.files ?? {})) {
    writeFileSync(join(target.dir, name), content, 'utf8');
  }
  target.edit((state) => Object.assign(state, structuredClone(scenario.state ?? {})));
  return target;
}

describe('init and then plan', { concurrency: 4 }, () => {
  for (const scenario of SCENARIOS) {
    for (const owner of Object.keys(scenario.owners)) {
      for (const applied of [false, true]) {
        const when = applied ? 'after apply' : 'before apply';
        test(`${scenario.name}, ${owner}, ${when}, proposes nothing`, async () => {
          const target = prepared(scenario);
          if (applied) {
            await target.run(['apply', '--yes', '--allow-destructive'], undefined, {
              env: scenario.env,
            });
          }

          const run = await init(target, owner, '--include', 'labels', '--include', 'milestones');

          assert.deepEqual(
            run.requests.filter((request) => !isRead(request)),
            [],
          );
          const { unread } = resultOf(run);
          assert.equal(run.status, unread.length > 0 ? 4 : 0, run.stderr);
          await assertEmptyPlan(target, unread.length);
        });
      }
    }
  }
});

describe('what init writes', () => {
  const two = (): Record<string, FakeOwner> => ({
    acme: account('org', {
      beta: repository({ settings: { has_wiki: false, description: 'B', topics: ['x'] } }),
      alpha: repository({ settings: { has_wiki: false, description: 'B', has_issues: false } }),
    }),
  });

  test('settings every repository shares go to defaults', async () => {
    const target = world(two());

    await init(target, 'acme');

    const { defaults, repos } = written(target).owners['acme']!;
    assert.equal(defaults?.['features']?.['wiki'], false);
    assert.equal(defaults?.['features']?.['issues'], undefined);
    assert.equal(defaults?.['repo']?.['description'], undefined);
    assert.equal(defaults?.['repo']?.['visibility'], undefined);
    assert.deepEqual(Object.keys(repos!), ['alpha', 'beta']);
    assert.equal((repos!['alpha']!['repo'] as { description: string }).description, 'B');
    assert.equal((repos!['alpha']!['features'] as { issues: boolean }).issues, false);
    await assertEmptyPlan(target, 0);
  });

  test('a subset has no defaults', async () => {
    const target = world(two());

    await init(target, 'acme', '--repo', 'alpha', '--repo', 'acme/beta');

    const { defaults, repos } = written(target).owners['acme']!;
    assert.equal(defaults, undefined);
    assert.deepEqual(Object.keys(repos!), ['alpha', 'beta']);
    await assertEmptyPlan(target, 0);
  });

  test('one repository has no defaults, and archived ones are listed', async () => {
    const target = world({
      solo: account('user', {
        kept: repository({ settings: { has_wiki: false } }),
        old: repository({ settings: { archived: true } }),
      }),
    });

    const run = await init(target, 'solo');

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(resultOf(run).archived, ['old']);
    assert.match(text(target), /# Archived repositories, left out: old/);
    assert.doesNotMatch(text(target), /archived:/);
    assert.equal(written(target).owners['solo']!.defaults, undefined);
    assert.deepEqual(Object.keys(written(target).owners['solo']!.repos!), ['kept']);
    await assertEmptyPlan(target, 0);
  });

  test('an account with nothing still gets a file that can be planned', async () => {
    const target = world({ solo: account('user', {}) });

    const run = await init(target, 'solo');

    assert.equal(run.status, 0, run.stderr);
    assert.equal(written(target).version, 1);
    await assertEmptyPlan(target, 0);
  });

  test('a family that cannot be read is left out with a comment', async () => {
    const target = world(two());
    target.edit((state) => {
      state.failures = { 'GET /repos/acme/alpha/environments': 403 };
    });

    const run = await init(target, 'acme');

    assert.equal(run.status, 0, run.stderr);
    assert.ok(resultOf(run).omitted.some((entry) => entry.family === 'environments'));
    assert.match(text(target), /# Left out environments: could not be read/);
  });

  test('a ruleset with a rule octoform does not model is left out', async () => {
    const target = world({
      acme: account('org', {
        alpha: repository({
          rulesets: [
            {
              id: 1,
              name: 'strange',
              target: 'branch',
              enforcement: 'active',
              conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
              rules: [{ type: 'deletion' }, { type: 'something_new' }],
            },
          ],
        }),
      }),
    });

    await init(target, 'acme');

    assert.equal(written(target).owners['acme']!.repos!['alpha']!['rulesets'], undefined);
    assert.match(text(target), /# Left out rulesets\.strange: .*something_new/);
  });

  test('a family the plan would block is taken out', async () => {
    const target = world({
      acme: account(
        'org',
        {},
        {
          rulesets: [
            {
              id: 5,
              name: 'queued',
              target: 'branch',
              enforcement: 'active',
              conditions: {
                ref_name: { include: ['refs/heads/main'], exclude: [] },
                repository_name: { include: ['~ALL'], exclude: [] },
              },
              rules: [{ type: 'merge_queue', parameters: { merge_method: 'MERGE' } }],
            },
          ],
        },
      ),
    });

    const run = await init(target, 'acme');

    assert.equal(run.status, 0, run.stderr);
    assert.equal(written(target).owners['acme']!.organization?.['rulesets'], undefined);
    assert.ok(resultOf(run).omitted.some((entry) => entry.family === 'organization.rulesets'));
    await assertEmptyPlan(target, 0);
  });

  test('names with line breaks or a hash cannot break a comment', async () => {
    const target = world({
      acme: account('org', {
        alpha: repository({
          rulesets: [
            {
              id: 1,
              name: 'a\ninjected: true # b',
              target: 'branch',
              enforcement: 'active',
              conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
              rules: [{ type: 'something\nversion: 9' }],
            },
          ],
          labels: [{ name: '#x\n- y', color: 'ffffff', description: null }],
        }),
      }),
    });

    const run = await init(target, 'acme', '--include', 'labels');

    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(text(target), /^\s*(injected|version: 9)/m);
    assert.deepEqual(Object.keys(written(target)), ['version', 'owners']);
    await assertEmptyPlan(target, 0);
  });

  test('a value that looks like a token is dropped', async () => {
    const token = `ghp_${'a'.repeat(36)}`;
    const target = world({
      solo: account('user', { alpha: repository({ settings: { description: token } }) }),
    });

    const run = await init(target, 'solo');

    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(text(target) + run.stdout, /ghp_a/);
    assert.match(text(target), /# Left out repo\.description: holds a value that looks like/);
  });
});

describe('the Actions policies init writes', () => {
  const policy = (
    id: number,
    name: string,
    rules: unknown[],
    conditions: Record<string, unknown> = {},
    source = 'Repository',
  ): Record<string, unknown> => ({
    id,
    name,
    source_type: source,
    target: 'actions',
    enforcement: 'active',
    conditions: { workflow_path: { include: ['~ALL'], exclude: [] }, ...conditions },
    rules,
  });
  const actors = (...held: Array<[string, number]>): Record<string, unknown> => ({
    type: 'restrict_actions_actors',
    parameters: { allowed_actors: held.map(([type, id]) => ({ type, id })) },
  });
  const events = (...held: string[]): Record<string, unknown> => ({
    type: 'restrict_action_events',
    parameters: { allowed_events: held },
  });
  const teams = { platform: { id: 110, name: 'platform', members: {} } };
  const anywhere = { repository_name: { include: ['~ALL'], exclude: [] } };

  test('are those of each scope, with teams and roles by name', async () => {
    const target = world({
      acme: account(
        'org',
        {
          alpha: repository({
            actionsPolicies: [
              policy(
                1,
                'ci',
                [
                  events('push'),
                  actors(['Team', 110], ['RepositoryRole', 5]),
                  { type: 'require_lockfile' },
                ],
                { workflow_path: { include: ['a.yml'], exclude: ['b.yml'] } },
              ),
              policy(2, 'none', [events(), actors()]),
            ],
          }),
        },
        {
          teams,
          actionsPolicies: [
            policy(3, 'everywhere', [actors(['Team', 110])], anywhere, 'Organization'),
          ],
        },
      ),
    });

    const run = await init(target, 'acme');

    assert.equal(run.status, 0, run.stderr);
    const { repos, organization } = written(target).owners['acme']!;
    assert.deepEqual(repos!['alpha']!['actions_policies'], [
      {
        name: 'ci',
        enforcement: 'active',
        workflows: ['a.yml'],
        exclude_workflows: ['b.yml'],
        allowed_events: ['push'],
        allowed_actors: { teams: ['platform'], roles: [5] },
        require_lockfile: true,
      },
      { name: 'none', enforcement: 'active', allowed_events: [], allowed_actors: {} },
    ]);
    assert.deepEqual(organization?.['actions_policies'], [
      {
        name: 'everywhere',
        enforcement: 'active',
        allowed_actors: { teams: ['platform'] },
        repositories: { include: ['~ALL'] },
      },
    ]);
    await assertEmptyPlan(target, 0);
  });

  test('keep a note for actors without a name and for unknown rules', async () => {
    const target = world({
      solo: account('user', {
        alpha: repository({
          actionsPolicies: [
            policy(1, 'ci', [events('push'), actors(['User', 600]), { type: 'something_new' }]),
          ],
        }),
      }),
    });

    const run = await init(target, 'solo');

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(written(target).owners['solo']!.repos!['alpha']!['actions_policies'], [
      { name: 'ci', enforcement: 'active', allowed_events: ['push'] },
    ]);
    const reasons = resultOf(run)
      .omitted.filter(({ family }) => family === 'actions_policies.ci')
      .map(({ reason }) => reason);
    assert.equal(reasons.length, 2);
    assert.match(reasons.join(' '), /actors this file cannot write by name/);
    assert.match(reasons.join(' '), /something_new/);
    await assertEmptyPlan(target, 0);
  });

  test('leave out one that selects repositories by id', async () => {
    const byId = { repository_id: { repository_ids: [1] } };
    const target = world({
      acme: account(
        'org',
        {},
        { actionsPolicies: [policy(3, 'chosen', [], byId, 'Organization')] },
      ),
    });

    const run = await init(target, 'acme');

    assert.equal(run.status, 0, run.stderr);
    assert.equal(written(target).owners['acme']!.organization?.['actions_policies'], undefined);
    assert.match(text(target), /# Left out organization\.actions_policies\.chosen: .*by id/);
    await assertEmptyPlan(target, 0);
  });

  test('are left out, not fatal, where they cannot be read', async () => {
    const target = world({ acme: account('org', { alpha: repository() }) });
    target.edit((state) => {
      state.failures = {
        'GET /repos/acme/alpha/actions/policies': 404,
        'GET /orgs/acme/actions/policies': 403,
      };
    });

    const run = await init(target, 'acme');

    assert.equal(run.status, 0, run.stderr);
    const families = resultOf(run).omitted.map(({ family }) => family);
    assert.ok(families.includes('actions_policies'));
    assert.ok(families.includes('organization.actions_policies'));
    await assertEmptyPlan(target, 0);
  });
});

describe('a read that GitHub stops', { concurrency: 4 }, () => {
  const world2 = (): Fixture =>
    world({
      acme: account('org', {
        alpha: repository({ settings: { has_wiki: false } }),
        beta: repository(),
      }),
    });
  const stops = [
    {
      name: 'a spent request limit',
      status: 5,
      code: 'github.rate-limit',
      stop: (target: Fixture, after: number): void =>
        target.edit((state) => {
          const reset = Math.floor(Date.now() / 1000) + 3600;
          state.spentLimit = { after: state.requests.length + after, status: 403, reset };
        }),
    },
    {
      name: 'a token no longer accepted',
      status: 3,
      code: 'auth.rejected',
      stop: (target: Fixture, after: number): void =>
        target.edit((state) => {
          state.revoked = { token: 'fake-token', after: state.requests.length + after };
        }),
    },
  ];
  /** How far through the run GitHub stops answering. */
  const points = [
    { when: 'early', at: () => 3 },
    { when: 'halfway', at: (total: number) => Math.floor(total / 2) },
    { when: 'three quarters through', at: (total: number) => Math.floor((total * 3) / 4) },
    { when: 'at the last request', at: (total: number) => total - 1 },
  ];

  for (const { name, status, code, stop } of stops) {
    for (const { when, at } of points) {
      test(`${name}, ${when}, writes nothing`, async () => {
        const total = (await init(world2(), 'acme')).requests.length;
        const target = world2();
        stop(target, at(total));

        const run = await init(target, 'acme');

        assert.equal(run.status, status, run.stdout + run.stderr);
        assert.equal((JSON.parse(run.stdout) as { error: { code: string } }).error.code, code);
        assert.equal(existsSync(join(target.dir, OUT)), false);
      });
    }
  }
});

describe('what every repository leaves out', () => {
  const failing = (routes: string[]): Fixture => {
    const target = world({
      acme: account('org', { alpha: repository(), beta: repository() }),
    });
    target.edit((state) => {
      state.failures = Object.fromEntries(routes.map((route) => [route, 403]));
    });
    return target;
  };
  const everywhere = [
    'GET /repos/acme/alpha/environments',
    'GET /repos/acme/beta/environments',
    'GET /repos/acme/alpha/autolinks',
    'GET /repos/acme/beta/autolinks',
    'GET /repos/acme/alpha/hooks',
  ];

  test('is said once in the file, on the repositories', async () => {
    const target = failing(everywhere);

    const run = await init(target, 'acme');

    const comments = text(target).replace(/\n\s*# /g, ' ');
    assert.equal(comments.match(/autolinks/g)?.length, 1, text(target));
    assert.match(
      comments,
      /Left out of every repository: autolinks, environments: could not be read: [^\n]*\n {4}repos:/,
    );
    assert.match(comments, /repos: Left out webhooks: could not be read: [^\n]*\n {6}alpha:/);
    const omitted = resultOf(run).omitted.filter(({ family }) => family === 'environments');
    assert.deepEqual(
      omitted.map((entry) => entry.repository),
      ['alpha', 'beta'],
    );
  });

  test('is said once in the text report', async () => {
    const target = failing(everywhere);

    const run = await target.run(['init', '--owner', 'acme', '--out', OUT]);

    assert.match(run.stdout, /^ {2}every repository: environments: could not be read: /m);
    assert.match(run.stdout, /^ {2}every repository: autolinks: could not be read: /m);
    assert.match(run.stdout, /^ {2}alpha: webhooks: could not be read: /m);
    assert.doesNotMatch(run.stdout, /(alpha|beta): (environments|autolinks):/);
  });

  test('stays with the repository when there is only one', async () => {
    const target = failing(everywhere);

    const run = await target.run(['init', '--owner', 'acme', '--out', OUT, '--repo', 'alpha']);

    assert.doesNotMatch(run.stdout + text(target), /every repository/);
    assert.match(run.stdout, /^ {2}alpha: environments: /m);
  });
});

describe('what init refuses', () => {
  test('an existing file, before anything is asked of GitHub', async () => {
    const target = world({ solo: account('user', {}) });
    writeFileSync(join(target.dir, OUT), 'mine\n', 'utf8');

    const run = await init(target, 'solo');

    assert.equal(run.status, 2);
    assert.match(run.stdout, /config\.not-written/);
    assert.deepEqual(run.requests, []);
    assert.equal(text(target), 'mine\n');
  });

  const usage: Array<[string, string[]]> = [
    ['no owner', []],
    ['two owners', ['--owner', 'a', '--owner', 'b']],
    ['a configuration', ['--owner', 'a', '--config', 'x.yml']],
    ['an unknown family', ['--owner', 'a', '--include', 'pages']],
  ];
  for (const [what, args] of usage) {
    test(what, async () => {
      const target = world({ solo: account('user', {}) });

      const run = await target.run(['init', '--out', OUT, ...args]);

      assert.equal(run.status, 2);
      assert.deepEqual(run.requests, []);
      assert.equal(existsSync(join(target.dir, OUT)), false);
    });
  }

  test('a repository the account does not have', async () => {
    const target = world({ solo: account('user', {}) });

    const run = await init(target, 'solo', '--repo', 'absent');

    assert.equal(run.status, 2);
    assert.equal(existsSync(join(target.dir, OUT)), false);
  });
});
