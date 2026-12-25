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
