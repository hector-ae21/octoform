/**
 * What a plan refuses, orders and leaves alone, held to the CLI against the
 * in-memory GitHub.
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { applyResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import { fixture } from './support/cli-harness.js';
import { stubClient } from './support/resource-stubs.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository, FakeState, FakeTeam } from './support/fake-github.js';
import type { Change } from '../src/types/index.js';

interface Planned {
  repo?: string;
  key: string;
  to: unknown;
  blocked?: string;
  warning?: string;
}

interface Plan {
  changes: Planned[];
  blocked: Planned[];
}

const ACTOR = 'admin';

function repository(over: Partial<FakeRepository> = {}): FakeRepository {
  return { properties: {}, rulesets: [], ...over, settings: { ...over.settings } };
}

function team(id: number, name: string, members: Record<string, string> = {}): FakeTeam {
  return { id, name, members };
}

function acme(over: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: { tool: repository() },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...over,
  };
}

/** A configuration of one organization, from the two blocks under it. */
function configured(
  owner: Partial<FakeOwner>,
  blocks: { organization?: object; defaults?: object },
  state: Partial<Pick<FakeState, 'failures'>> = {},
): Fixture {
  const target = fixture(JSON.stringify({ version: 1, owners: { acme: blocks } }), {
    acme: acme(owner),
  });
  target.edit((held) => Object.assign(held, state));
  return target;
}

async function plan(target: Fixture): Promise<Plan & { run: CliRun }> {
  const run = await target.run(['plan', '--format', 'json', '--concurrency', '1']);
  const { owners } = JSON.parse(run.stdout) as { owners: Array<{ result: Plan }> };
  assert.ok(owners[0], run.stdout);
  return { ...owners[0].result, run };
}

const keys = (changes: Planned[]): string[] => changes.map((change) => change.key).sort();

function reasonFor(result: Plan, key: string): string {
  return result.blocked.find((change) => change.key === key)?.blocked ?? '';
}

const asked = (run: CliRun, path: RegExp): string[] =>
  run.requests.map((request) => request.path).filter((entry) => path.test(entry));

const role = (users: string[], teams: string[]): FakeOwner['roles'] => [
  { id: 9, name: 'Auditor', users, teams },
];

describe('organization roles held through a team', { concurrency: true }, () => {
  const owner = {
    teams: { core: team(1, 'core', { ana: 'member' }) },
    roles: role(['bob'], ['core']),
  };

  test('are not revoked from the person, only from who holds them directly', async () => {
    const result = await plan(
      configured(owner, {
        organization: { roles: { Auditor: { teams: ['core'], authoritative: true } } },
      }),
    );

    assert.deepEqual(keys(result.changes), ['organization.roles.Auditor.users.bob']);
    assert.deepEqual(result.blocked, []);
  });

  test('do not count as the direct grant a declared user is given', async () => {
    const result = await plan(
      configured(owner, { organization: { roles: { Auditor: { users: ['ana', 'bob'] } } } }),
    );

    assert.deepEqual(keys(result.changes), ['organization.roles.Auditor.users.ana']);
  });
});

describe('a role the running account holds through teams', { concurrency: true }, () => {
  const blocks = {
    organization: { roles: { Auditor: { teams: ['core'], authoritative: true } } },
  };
  const key = 'organization.roles.Auditor.teams.gone';
  const owner = (core: Record<string, string>, users: string[] = []): Partial<FakeOwner> => ({
    teams: { core: team(1, 'core', core), gone: team(2, 'gone', { [ACTOR]: 'member' }) },
    roles: role(users, ['core', 'gone']),
  });

  test('is not revoked from the only one of them that gives it', async () => {
    const result = await plan(configured(owner({}), blocks));

    assert.match(reasonFor(result, key), /only through teams, this one among them/u);
    assert.deepEqual(result.changes, []);
  });

  test('is revoked when a team that stays gives it too', async () => {
    const result = await plan(configured(owner({ [ACTOR]: 'member' }), blocks));

    assert.deepEqual(keys(result.changes), [key]);
  });

  test('asks about no membership when the account holds it directly', async () => {
    const result = await plan(configured(owner({}, [ACTOR]), blocks));

    assert.deepEqual(asked(result.run, /memberships/u), []);
  });

  test('is revoked from an account that owns the organization', async () => {
    const result = await plan(configured({ ...owner({}), admins: [ACTOR] }, blocks));

    assert.deepEqual(keys(result.changes), [key]);
    assert.equal(asked(result.run, /orgs\/acme\/memberships/u).length, 1);
  });

  test('asks who the account is only when it would otherwise be refused', async () => {
    const result = await plan(configured(owner({ [ACTOR]: 'member' }), blocks));

    assert.deepEqual(asked(result.run, /orgs\/acme\/memberships/u), []);
  });

  test('is not revoked when the membership cannot be read', async () => {
    const result = await plan(
      configured(owner({}), blocks, {
        failures: { [`GET /orgs/acme/teams/gone/memberships/${ACTOR}`]: 403 },
      }),
    );

    assert.match(reasonFor(result, key), /could not read whether/u);
  });
});

describe('a team with access through an organization role', { concurrency: true }, () => {
  const through = (teams: Record<string, string>, base: string): Partial<FakeOwner> => ({
    teams: {
      ops: team(1, 'ops', { [ACTOR]: 'member' }),
      core: team(2, 'core', { [ACTOR]: 'member' }),
    },
    repos: { tool: repository({ teams }) },
    roles: [{ id: 9, name: 'everywhere', users: [], teams: ['ops'], base_role: base }],
  });
  const granting = (teams: Record<string, string>): { defaults: object } => ({
    defaults: { access: { teams } },
  });
  const key = 'access.teams.ops';
  const apply = ['apply', '--yes', '--allow-destructive', '--concurrency', '1'];

  test('has its grant revoked once, and the role is then left alone', async () => {
    const target = configured(through({ ops: 'maintain' }, 'read'), granting({ ops: 'none' }));
    assert.deepEqual(keys((await plan(target)).changes), [key]);

    const applied = await target.run(apply);
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.equal(applied.writes.length, 1);

    const again = await plan(target);
    assert.deepEqual(again.changes, []);
    assert.match(reasonFor(again, key), /has read access through an organization role/u);
    assert.deepEqual((await target.run(apply)).writes, []);
  });

  for (const [level, changes, blocked] of [
    ['write', [], []],
    ['triage', [], [key]],
    ['maintain', [key], []],
  ] as const) {
    test(`is compared with ${level} when the role gives write`, async () => {
      const result = await plan(configured(through({}, 'write'), granting({ ops: level })));

      assert.deepEqual(keys(result.changes), changes);
      assert.deepEqual(keys(result.blocked), blocked);
    });
  }

  test('counts as keeping admin, and is not guarded as a loss', async () => {
    const result = await plan(
      configured(through({ core: 'admin' }, 'admin'), granting({ ops: 'none', core: 'none' })),
    );

    assert.deepEqual(keys(result.changes), ['access.teams.core']);
    assert.match(reasonFor(result, key), /has admin access through an organization role/u);
  });
});

describe('a team that gives the running account a repository', { concurrency: true }, () => {
  const owner = (
    over: Partial<FakeOwner> = {},
    repo: Partial<FakeRepository> = {},
    members: Record<string, string> = { [ACTOR]: 'member' },
  ): Partial<FakeOwner> => ({
    teams: { ops: team(1, 'ops', members) },
    repos: { tool: repository({ teams: { ops: 'admin' }, ...repo }) },
    ...over,
  });
  const granting = (level: string): { defaults: object } => ({
    defaults: { access: { teams: { ops: level } } },
  });

  for (const level of ['none', 'write']) {
    test(`is not set to ${level} on it`, async () => {
      const result = await plan(configured(owner(), granting(level)));

      assert.match(reasonFor(result, 'access.teams.ops'), /has no other admin access/u);
      assert.deepEqual(result.changes, []);
    });
  }

  for (const [when, held] of [
    ['the account owns the organization', owner({ admins: [ACTOR] })],
    ['the account has admin of its own', owner({}, { collaborators: { [ACTOR]: 'admin' } })],
    ['the account is not on the team', owner({}, {}, {})],
  ] as const) {
    test(`is removed when ${when}`, async () => {
      const result = await plan(configured(held, granting('none')));

      assert.deepEqual(keys(result.changes), ['access.teams.ops']);
    });
  }

  test('is left when the answer cannot be read', async () => {
    const result = await plan(
      configured(owner(), granting('none'), {
        failures: { [`GET /orgs/acme/memberships/${ACTOR}`]: 403 },
      }),
    );

    assert.match(reasonFor(result, 'access.teams.ops'), /could not read whether/u);
  });

  test('asks nothing when no access is taken away', async () => {
    const result = await plan(configured(owner({}, { teams: { ops: 'read' } }), granting('write')));

    assert.deepEqual(asked(result.run, /memberships/u), []);
  });

  for (const level of ['read', 'triage', 'write', 'maintain', 'auditor']) {
    test(`is removed while it only has ${level}`, async () => {
      const result = await plan(configured(owner({}, { teams: { ops: level } }), granting('none')));

      assert.deepEqual(keys(result.changes), ['access.teams.ops']);
      assert.deepEqual(asked(result.run, /memberships/u), []);
    });
  }

  test('is left when its custom role is read as giving admin', async () => {
    const result = await plan(
      configured(owner({ adminRoles: ['keeper'] }, { teams: { ops: 'keeper' } }), granting('none')),
    );

    assert.match(reasonFor(result, 'access.teams.ops'), /has no other admin access/u);
  });

  test('is removed when another team that keeps admin has the account', async () => {
    const teams = {
      ops: team(1, 'ops', { [ACTOR]: 'member' }),
      core: team(2, 'core', { [ACTOR]: 'member' }),
    };
    const result = await plan(
      configured(
        { ...owner({}, { teams: { ops: 'admin', core: 'admin' } }), teams },
        granting('none'),
      ),
    );

    assert.deepEqual(keys(result.changes), ['access.teams.ops']);
  });

  test('asks about the account once, however many repositories there are', async () => {
    const tool = repository({ teams: { ops: 'admin' } });
    const target = configured(
      owner({ repos: { one: tool, two: tool, three: tool, four: tool } }),
      granting('none'),
    );
    const run = await target.run(['plan', '--format', 'json', '--concurrency', '4']);

    assert.equal(asked(run, /teams\/ops\/memberships/u).length, 1, run.stdout);
    assert.equal(asked(run, /orgs\/acme\/memberships/u).length, 1);
  });
});

describe('membership changes that reach the running account', { concurrency: true }, () => {
  const members = (slug: string, declared: object): { organization: object } => ({
    organization: { teams: { [slug]: { membership: declared } } },
  });

  test('it is not demoted from maintainer, while somebody else is', async () => {
    const result = await plan(
      configured(
        { teams: { core: team(1, 'core', { [ACTOR]: 'maintainer', ana: 'maintainer' }) } },
        members('core', { members: [ACTOR, 'ana'] }),
      ),
    );

    assert.match(reasonFor(result, `organization.membership.core.${ACTOR}`), /would demote/u);
    assert.deepEqual(keys(result.changes), ['organization.membership.core.ana']);
  });

  const deleting = {
    organization: { teams: { gone: { mode: 'absent' } }, roles: { Auditor: {} } },
  };
  const holding = (core: Record<string, string>): Partial<FakeOwner> => ({
    teams: { core: team(1, 'core', core), gone: team(2, 'gone', { [ACTOR]: 'member' }) },
    roles: role([], ['core', 'gone']),
  });

  test('a team that alone gives it a role is not deleted', async () => {
    const result = await plan(configured(holding({}), deleting));

    assert.match(reasonFor(result, 'organization.teams.gone'), /organization role "Auditor"/u);
  });

  test('a team is deleted when another gives the role too', async () => {
    const result = await plan(configured(holding({ [ACTOR]: 'member' }), deleting));

    assert.deepEqual(keys(result.changes), ['organization.teams.gone']);
  });

  test('an owner may delete the team that alone gives them a role', async () => {
    const result = await plan(configured({ ...holding({}), admins: [ACTOR] }, deleting));

    assert.deepEqual(keys(result.changes), ['organization.teams.gone']);
  });

  test('an owner listed as a member is satisfied by being a maintainer', async () => {
    const result = await plan(
      configured(
        {
          admins: ['boss'],
          teams: { core: team(1, 'core', { boss: 'maintainer', ana: 'maintainer' }) },
        },
        members('core', { members: ['boss', 'ana'] }),
      ),
    );

    assert.deepEqual(keys(result.changes), ['organization.membership.core.ana']);
    assert.deepEqual(result.blocked, []);
  });

  test('the owners are not asked for when no member is seen as maintainer', async () => {
    const result = await plan(
      configured(
        { teams: { core: team(1, 'core', { ana: 'member' }) } },
        members('core', { members: ['ana'] }),
      ),
    );

    assert.deepEqual(asked(result.run, /\/members$/u).length, 2);
    assert.ok(result.run.requests.every((request) => !request.query?.includes('role=admin')));
  });
});

describe('deleting a team with child teams', { concurrency: true }, () => {
  const teams = {
    top: team(1, 'top'),
    middle: { ...team(2, 'middle'), parent: 'top' },
    leaf: { ...team(3, 'leaf'), parent: 'middle' },
  };

  test('names every descendant GitHub deletes with it', async () => {
    const result = await plan(
      configured({ teams }, { organization: { teams: { top: { mode: 'absent' } } } }),
    );

    assert.equal(
      result.changes[0]?.warning,
      'GitHub deletes its child teams with it: middle, leaf',
    );
  });

  test('warns of nothing when every descendant is declared', async () => {
    const absent = { mode: 'absent' };
    const result = await plan(
      configured(
        { teams },
        { organization: { teams: { top: absent, middle: absent, leaf: absent } } },
      ),
    );

    assert.deepEqual(
      result.changes.map((change) => change.warning),
      [undefined, undefined, undefined],
    );
  });
});

describe('repository changes that wait for the organization', { concurrency: true }, () => {
  const byProperty = (tier: object): { organization: object; defaults: object } => ({
    organization: {
      properties: { tier },
      rulesets: [
        {
          name: 'gold',
          target_branches: ['main'],
          repositories: { properties: [{ name: 'tier', values: ['gold'] }] },
          block_force_push: true,
        },
      ],
    },
    defaults: { properties: { tier: 'gold' } },
  });
  const dependents = ['organization.rulesets.gold', 'properties.tier'];

  test('are blocked when the definition they need cannot be created', async () => {
    const result = await plan(
      configured(
        {},
        byProperty({
          value_type: 'single_select',
          allowed_values: ['gold'],
          default_value: 'lead',
        }),
      ),
    );

    for (const key of dependents) {
      assert.match(reasonFor(result, key), /waits for organization\.properties\.tier/u);
    }
    assert.deepEqual(result.changes, []);
  });

  test('are planned when the definition that exists cannot be changed', async () => {
    const result = await plan(
      configured(
        { properties: { tier: { value_type: 'string', source_type: 'enterprise' } } },
        byProperty({ value_type: 'string', description: 'Changed' }),
      ),
    );

    assert.deepEqual(keys(result.changes), dependents);
  });

  test('are not attempted when the definition fails to apply', async () => {
    const target = configured({}, byProperty({ value_type: 'string' }), {
      failures: { 'PUT /orgs/acme/properties/schema/tier': 422 },
    });
    const run = await target.run(['apply', '--yes']);

    assert.deepEqual(
      run.writes.map((request) => request.path),
      ['/orgs/acme/properties/schema/tier'],
      run.stdout,
    );
  });

  test('give no value to a property the organization deletes', async () => {
    const target = configured(
      { properties: { tier: { value_type: 'string' } } },
      {
        organization: { properties: { tier: { mode: 'absent' } } },
        defaults: { properties: { Tier: 'gold' } },
      },
    );

    const result = await plan(target);
    assert.match(reasonFor(result, 'properties.Tier'), /is "absent".*takes no value/u);

    const run = await target.run(['apply', '--yes', '--allow-destructive']);
    assert.deepEqual(
      run.writes.map((request) => `${request.method} ${request.path}`),
      ['DELETE /orgs/acme/properties/schema/tier'],
      run.stdout,
    );
  });

  const granting = (declared: object): { organization: object; defaults: object } => ({
    organization: { teams: { ops: declared } },
    defaults: { access: { teams: { ops: 'write' } } },
  });

  test('a grant to a team that cannot be created is blocked', async () => {
    const result = await plan(configured({}, granting({ parent: 'nowhere' })));

    assert.match(reasonFor(result, 'access.teams.ops'), /waits for organization\.teams\.ops/u);
  });

  for (const [what, declared, owner, route] of [
    ['created', {}, {}, 'POST /orgs/acme/teams'],
    [
      'renamed',
      { rename_from: ['old'] },
      { teams: { old: team(1, 'old') } },
      'PATCH /orgs/acme/teams/old',
    ],
  ] as const) {
    test(`a grant is not sent when the team is not ${what}`, async () => {
      const target = configured(owner, granting(declared), { failures: { [route]: 422 } });
      const run = await target.run(['apply', '--yes']);

      assert.equal(run.writes.length, 1, run.stdout);
    });
  }

  test('a grant does not wait for a change that keeps the team where it is', async () => {
    const target = configured(
      { teams: { ops: team(1, 'ops') } },
      granting({ description: 'Operations' }),
      { failures: { 'PATCH /orgs/acme/teams/ops': 422 } },
    );
    const run = await target.run(['apply', '--yes']);

    assert.equal(run.writes.length, 2, run.stdout);
  });
});

describe('a branch the same run creates', { concurrency: true }, () => {
  const make = (state: Partial<Pick<FakeState, 'failures'>> = {}): Fixture => {
    const target = configured(
      {},
      {
        defaults: {
          ensure_branches: ['develop'],
          branch_protection: [{ branch: 'develop', allow_force_pushes: false }],
          files: [{ path: 'NOTICE', from: 'seed.txt', branch: 'develop' }],
        },
      },
      state,
    );
    writeFileSync(join(target.dir, 'seed.txt'), 'Seeded\n');
    return target;
  };

  test('is written to and protected in that run', async () => {
    const target = make();
    const run = await target.run(['apply', '--yes']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    const held = target.state().owners.acme?.repos.tool;
    assert.equal(held?.files?.NOTICE, 'Seeded\n');
    assert.ok(held?.protection?.develop);
  });

  test('is left alone by everything when it is not created', async () => {
    const run = await make({
      failures: { 'POST /repos/acme/tool/git/refs': 422 },
    }).run(['apply', '--yes']);

    assert.deepEqual(
      run.writes.map((request) => request.path),
      ['/repos/acme/tool/git/refs'],
      run.stdout,
    );
    assert.match(run.stdout, /writes to a branch that was not created/u);
    assert.match(run.stdout, /protects a branch that was not created/u);
  });
});

describe('one of two branches that is not created', { concurrency: true }, () => {
  test('holds back only what targets it', async () => {
    const target = configured(
      { repos: { tool: repository({ refusedBranches: ['broken'] }) } },
      {
        defaults: {
          ensure_branches: ['develop', 'broken'],
          branch_protection: [
            { branch: 'develop', allow_force_pushes: false },
            { branch: 'broken', allow_force_pushes: false },
          ],
          files: [
            { path: 'NOTICE', from: 'seed.txt', branch: 'develop' },
            { path: 'OTHER', from: 'seed.txt', branch: 'broken' },
          ],
        },
      },
    );
    writeFileSync(join(target.dir, 'seed.txt'), 'Seeded\n');

    const run = await target.run(['apply', '--yes']);

    const held = target.state().owners.acme?.repos.tool;
    assert.deepEqual(Object.keys(held?.files ?? {}), ['NOTICE'], run.stdout);
    assert.deepEqual(Object.keys(held?.protection ?? {}), ['develop']);
  });
});

describe('a seed file', { concurrency: true }, () => {
  const sha256 = '9fea0147f50e2793f7bfd3bee61b188794abedd21c2d5e6ee1ad12f94499e2cd';
  const make = (): Fixture => {
    const target = configured({}, { defaults: { files: [{ path: 'NOTICE', from: 'seed.txt' }] } });
    writeFileSync(join(target.dir, 'seed.txt'), 'Seeded\n');
    return target;
  };

  test('is planned with its size and digest', async () => {
    const result = await plan(make());

    assert.match(String(result.changes[0]?.to), /\(7 bytes, sha256 9fea0147f50e\)$/u);
    assert.match(result.run.stdout, new RegExp(sha256, 'u'));
  });

  test('that changed since the plan was saved refuses the file', async () => {
    const target = make();
    await target.run(['plan', '--out', 'plan.json']);
    writeFileSync(join(target.dir, 'seed.txt'), 'Changed\n');

    const run = await target.run(['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(run.status, 2, run.stdout);
    assert.deepEqual(run.writes, []);
    assert.match(run.stderr, /GitHub no longer matches what the plan recorded/u);
  });

  test('that is not what was planned is not written', async () => {
    const { octokit, calls } = stubClient();
    const change: Change = {
      id: 'acme/tool#files.NOTICE',
      owner: 'acme',
      repo: 'tool',
      key: 'files.NOTICE',
      from: null,
      to: 'seed',
      operation: 'create',
      risk: 'normal',
      prerequisites: [],
      payload: { file: { path: 'NOTICE', from: 'package.json' }, size: 1, sha256 },
    };

    const [outcome] = await applyResources(
      RESOURCES,
      'repository',
      { repo: 'tool', write: () => ({ octokit, owner: 'acme', repo: 'tool', renamed: () => {} }) },
      [change],
    );

    assert.equal(outcome?.outcome, 'failed');
    assert.match(String(outcome?.error), /changed after this change was planned/u);
    assert.deepEqual(calls, []);
  });
});

describe('names GitHub matches without case', { concurrency: true }, () => {
  test('an environment spelled in another case is not created again', async () => {
    const result = await plan(
      configured(
        {
          repos: {
            tool: repository({
              environments: [
                { name: 'production', protection_rules: [], deployment_branch_policy: null },
              ],
            }),
          },
        },
        { defaults: { environments: [{ name: 'Production' }] } },
      ),
    );

    assert.deepEqual([result.changes, result.blocked], [[], []]);
  });

  test('a label spelled in another case is renamed, once', async () => {
    const target = configured(
      { repos: { tool: repository({ labels: [{ name: 'bug', color: '000000' }] }) } },
      { defaults: { labels: [{ name: 'Bug' }] } },
    );

    const run = await target.run(['apply', '--yes']);

    assert.deepEqual(
      run.writes.map((request) => [request.method, request.body]),
      [['PATCH', { new_name: 'Bug' }]],
      run.stdout,
    );
    assert.deepEqual((await plan(target)).changes, []);
  });

  test('a role spelled in another case is the role', async () => {
    const result = await plan(
      configured(
        { roles: role([], []) },
        { organization: { roles: { auditor: { users: ['ana'] } } } },
      ),
    );

    assert.deepEqual(keys(result.changes), ['organization.roles.auditor.users.ana']);
  });
});

describe('a merge queue declared in part', { concurrency: true }, () => {
  const blocks = {
    defaults: {
      rulesets: [
        { name: 'queue', target_branches: ['main'], merge_queue: { merge_method: 'SQUASH' } },
      ],
    },
  };
  const parameters = (run: CliRun): unknown =>
    (run.writes[0]?.body as { rules: Array<{ parameters: unknown }> }).rules[0]?.parameters;
  const defaults = {
    merge_method: 'SQUASH',
    grouping_strategy: 'ALLGREEN',
    max_entries_to_build: 5,
    max_entries_to_merge: 5,
    min_entries_to_merge: 1,
    min_entries_to_merge_wait_minutes: 5,
    check_response_timeout_minutes: 60,
  };

  test('is created whole and then matches', async () => {
    const target = configured({}, blocks);

    const run = await target.run(['apply', '--yes']);

    assert.deepEqual(parameters(run), defaults);
    assert.deepEqual((await plan(target)).changes, []);
  });

  test('keeps what is stored for the parameters not declared', async () => {
    const stored = { ...defaults, merge_method: 'MERGE', max_entries_to_build: 9 };
    const target = configured(
      {
        repos: {
          tool: repository({
            rulesets: [
              {
                id: 1,
                name: 'queue',
                target: 'branch',
                enforcement: 'active',
                conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
                bypass_actors: [],
                rules: [{ type: 'merge_queue', parameters: stored }],
              },
            ],
          }),
        },
      },
      blocks,
    );

    const run = await target.run(['apply', '--yes']);

    assert.deepEqual(parameters(run), { ...stored, merge_method: 'SQUASH' });
    assert.deepEqual((await plan(target)).changes, []);
  });
});
