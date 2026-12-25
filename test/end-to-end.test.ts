/**
 * The CLI as an operator runs it: a YAML file, a token, and a GitHub that
 * remembers what it was told.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeState } from './support/fake-github.js';

const organizationBlock = `
    organization:
      profile: { description: Governed }
      members: { base_permission: read }
      properties:
        tier: { value_type: single_select, allowed_values: [gold, silver] }
      rulesets:
        - name: org-main
          target_branches: [main]
          repositories: { include: ['*'] }
          bypass: [{ teams: [reviewers] }]
          block_force_push: true
      teams:
        core: { description: Core, privacy: closed, membership: { members: [dev] } }
      roles:
        Security manager: { teams: [core] }
    defaults:
      features: { wiki: false }
      properties: { tier: gold }
      rulesets:
        - name: repo-main
          target_branches: [main]
          bypass: [{ teams: [reviewers] }]
          block_deletion: true
`;

function config(...logins: string[]): string {
  return `version: 1\nowners:\n${logins.map((login) => `  ${login}:${organizationBlock}`).join('')}`;
}

function organization(id: number, repos = ['alpha', 'beta']): FakeOwner {
  return {
    id,
    kind: 'org',
    settings: { description: 'Old', default_repository_permission: 'write' },
    repos: Object.fromEntries(
      repos.map((name) => [name, { settings: { has_wiki: true }, properties: {}, rulesets: [] }]),
    ),
    properties: {},
    rulesets: [],
    teams: { reviewers: { id: id * 10, name: 'reviewers', members: {} } },
    roles: [{ id: 9, name: 'Security manager', users: [], teams: [] }],
  };
}

const oneOwner = (): Fixture => fixture(config('acme'), { acme: organization(11) });
const twoOwners = (): Fixture =>
  fixture(config('acme', 'globex'), { acme: organization(11), globex: organization(12) });

interface PlanData {
  owner: string;
  changes: Array<{ id: string; repo?: string; key: string }>;
  blocked: Array<{ id: string; blocked?: string }>;
}

/** The plan of each owner in the document a `plan --format json` run printed. */
function plans(run: CliRun): PlanData[] {
  const { owners } = JSON.parse(run.stdout) as {
    owners: Array<{ owner: string; result: Omit<PlanData, 'owner'> }>;
  };
  return owners.map(({ owner, result }) => ({ owner, ...result }));
}

async function save(target: Fixture): Promise<void> {
  const saved = await target.run(['plan', '--out', 'plan.json', '--concurrency', '1']);
  assert.equal(saved.status, 1, saved.stderr + saved.stdout);
}

const applySaved = ['apply', '--plan', 'plan.json', '--yes', '--concurrency', '1'];

function assertRefused(run: CliRun, named: RegExp): void {
  assert.equal(run.status, 2, run.stdout + run.stderr);
  assert.deepEqual(run.writes, []);
  assert.match(run.stderr, named);
  assert.match(run.stderr, /plan again|'octoform plan'/);
}

describe('end to end', { concurrency: true }, () => {
  for (const [name, make, owners] of [
    ['one owner', oneOwner, ['acme']],
    ['two owners', twoOwners, ['acme', 'globex']],
  ] as const) {
    test(`plan, apply and plan again converge for ${name}`, async () => {
      const target = make();
      const first = await target.run(['plan', '--format', 'json']);
      assert.equal(first.status, 1, first.stderr);
      assert.equal(plans(first).length, owners.length);

      const applied = await target.run(['apply', '--yes']);
      assert.equal(applied.status, 0, applied.stdout + applied.stderr);
      assert.match(applied.stdout, /All changes applied\./);

      const state = target.state();
      for (const login of owners) {
        const held = state.owners[login] as FakeOwner;
        assert.equal(held.settings.description, 'Governed');
        assert.ok(held.properties.tier);
        assert.equal(held.rulesets.length, 1);
        assert.deepEqual(held.teams.core?.members, { dev: 'member' });
        assert.deepEqual(held.roles[0]?.teams, ['core']);
        assert.equal(held.repos.alpha?.properties.tier, 'gold');
        assert.equal(held.repos.beta?.rulesets.length, 1);
      }

      const again = await target.run(['plan', '--format', 'json']);
      assert.equal(again.status, 0, again.stdout);
      for (const plan of plans(again)) {
        assert.deepEqual([plan.changes, plan.blocked], [[], []]);
      }
    });
  }

  test('a personal account reports the organization block as blocked, with a reason', async () => {
    const solo: FakeOwner = { ...organization(13), kind: 'user', teams: {}, roles: [] };
    const target = fixture(
      `version: 1
owners:
  solo:
    organization:
      profile: { description: Governed }
      teams: { core: { description: Core } }
    defaults:
      features: { wiki: false }
`,
      { solo },
    );

    const applied = await target.run(['apply', '--yes']);
    assert.equal(applied.status, 4, applied.stdout + applied.stderr);
    const again = await target.run(['plan', '--format', 'json']);
    assert.equal(again.status, 4);
    const [plan] = plans(again);
    assert.deepEqual(plan?.changes, []);
    assert.equal(plan?.blocked.length, 2);
    for (const change of plan?.blocked ?? []) assert.match(change.blocked ?? '', /personal/);
  });

  for (const [name, make] of [
    ['one owner', oneOwner],
    ['two owners', twoOwners],
  ] as const) {
    test(`a saved plan sends what apply sends, in the same order, for ${name}`, async () => {
      const direct = make();
      const viaPlan = make();
      const [applied] = await Promise.all([
        direct.run(['apply', '--yes', '--concurrency', '1']),
        save(viaPlan),
      ]);
      const saved = await viaPlan.run(applySaved);

      assert.equal(applied.status, 0, applied.stderr);
      assert.equal(saved.status, 0, saved.stdout + saved.stderr);
      assert.match(saved.stdout, /All changes applied\./);
      assert.deepEqual(saved.writes, applied.writes);
    });
  }

  const drift: ReadonlyArray<[string, (state: FakeState) => void, RegExp]> = [
    [
      'a value moved on GitHub',
      (state) => {
        (state.owners.acme as FakeOwner).settings.description = 'Moved';
      },
      /organization\.profile\.description.*Moved/,
    ],
    [
      'somebody else already applied a change',
      (state) => {
        (state.owners.acme as FakeOwner).settings.description = 'Governed';
      },
      /organization\.profile\.description/,
    ],
    [
      'a repository cannot be read',
      (state) => {
        state.failures['GET /repos/acme/alpha'] = 500;
      },
      /acme\/alpha.*could not be read/,
    ],
  ];

  for (const [name, change, named] of drift) {
    test(`a saved plan is refused whole when ${name}`, async () => {
      const target = oneOwner();
      await save(target);
      target.edit(change);
      assertRefused(await target.run(applySaved), named);
    });
  }

  test('nothing is written for the first owner when the second is stale', async () => {
    const target = twoOwners();
    await save(target);
    target.edit((state) => {
      (state.owners.globex as FakeOwner).repos.beta!.settings.has_wiki = false;
    });
    assertRefused(await target.run(applySaved), /globex\/beta.*features\.wiki/);
  });

  test('a saved plan naming an owner the configuration does not declare is refused', async () => {
    const target = fixture(config('acme'), {
      acme: organization(11),
      globex: organization(12),
    });
    await save(target);
    const path = join(target.dir, 'plan.json');
    const artifact = JSON.parse(readFileSync(path, 'utf8')) as {
      owners: Array<Record<string, unknown>>;
    };
    const copied = JSON.stringify(artifact.owners[0]).replaceAll('"acme#', '"globex#');
    artifact.owners.push({
      ...(JSON.parse(copied.replaceAll('"acme/', '"globex/')) as Record<string, unknown>),
      login: 'globex',
      id: 12,
    });
    writeFileSync(path, JSON.stringify(artifact));

    assertRefused(await target.run(applySaved), /globex: is no longer declared/);
  });

  test('a change whose report reads the same is refused as sending something else', async () => {
    const target = oneOwner();
    await save(target);
    target.edit((state) => {
      (state.owners.acme as FakeOwner).teams.reviewers!.id = 999;
    });
    const run = await target.run(applySaved);
    assertRefused(run, /rulesets\.repo-main: what would be sent has changed since the plan/);
    assert.doesNotMatch(run.stderr, /was planned as/);
  });

  test('a saved plan from another octoform version is refused', async () => {
    const target = oneOwner();
    await save(target);
    const path = join(target.dir, 'plan.json');
    const artifact = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    writeFileSync(path, JSON.stringify({ ...artifact, octoformVersion: '0.0.0' }));

    const run = await target.run(applySaved);
    assert.equal(run.status, 2);
    assert.deepEqual(run.writes, []);
    assert.match(run.stderr, /octoform-version-mismatch/);
  });

  test('a narrowed run leaves organization changes out and says so once', async () => {
    const target = twoOwners();
    const run = await target.run(['plan', '--repo', 'acme/alpha', '--format', 'json']);
    assert.equal(run.status, 1, run.stderr);
    const [plan] = plans(run);
    assert.ok(plan?.changes.length);
    assert.ok(plan.changes.every((change) => change.repo === 'alpha'));
    assert.equal(run.stderr.match(/organization changes are left out/g)?.length, 1);
  });

  test('organization changes are planned when no repository matches', async () => {
    const target = fixture(config('acme'), { acme: organization(11, []) });
    const run = await target.run(['plan', '--format', 'json']);
    assert.equal(run.status, 1, run.stderr);
    assert.ok(plans(run)[0]?.changes.some((change) => change.key.startsWith('organization.')));
  });

  for (const flag of [
    ['--owner', 'acme'],
    ['--repo', 'alpha'],
    ['--type', 'lib'],
  ]) {
    test(`apply --plan refuses ${flag[0]}`, async () => {
      const run = await oneOwner().run(['apply', '--plan', 'plan.json', ...flag]);
      assert.equal(run.status, 2);
      assert.match(run.stderr, new RegExp(`${flag[0]}`));
      assert.deepEqual(run.requests, []);
    });
  }

  test('apply --plan maps a GitHub refusal to its exit status', async () => {
    const target = oneOwner();
    await save(target);
    target.edit((state) => {
      state.failures['GET /orgs/acme'] = 403;
    });
    const run = await target.run(applySaved);
    assert.equal(run.status, 3, run.stderr);
    assert.deepEqual(run.writes, []);
  });

  test('a role naming only teams does not revoke it from the running account', async () => {
    const owner = organization(11);
    owner.teams.security = { id: 2, name: 'security', members: {} };
    owner.roles = [{ id: 9, name: 'Security manager', users: ['Admin'], teams: [] }];
    const target = fixture(
      `version: 1
owners:
  acme:
    organization:
      roles:
        Security manager: { teams: [security], authoritative: true }
`,
      { acme: owner },
    );

    const planned = await target.run(['plan']);
    assert.equal(planned.status, 4, planned.stdout + planned.stderr);
    assert.match(
      planned.stdout,
      /organization\.roles\.Security manager\.teams\.security: \(unset\) -> Security manager  \[skipped: it would revoke the role from "admin"/,
    );
    assert.doesNotMatch(planned.stdout, /users\.Admin/);

    const applied = await target.run(['apply', '--yes']);
    assert.equal(applied.status, 4, applied.stdout + applied.stderr);
    assert.deepEqual(applied.writes, []);
  });

  test('authoritative lists that name nobody are reported as blocked', async () => {
    const owner = organization(11);
    owner.teams.core = { id: 1, name: 'core', members: { dev: 'member' } };
    owner.roles = [{ id: 9, name: 'Security manager', users: ['dev'], teams: [] }];
    const target = fixture(
      `version: 1
owners:
  acme:
    organization:
      teams:
        core: { membership: { authoritative: true } }
      roles:
        Security manager: { users: [], authoritative: true }
`,
      { acme: owner },
    );

    const planned = await target.run(['plan']);
    assert.equal(planned.status, 4, planned.stdout + planned.stderr);
    assert.match(
      planned.stdout,
      /organization\.membership\.core: \(unset\) -> nobody  \[skipped: an authoritative membership that names nobody would empty the team/,
    );
    assert.match(
      planned.stdout,
      /organization\.roles\.Security manager: \(unset\) -> nobody  \[skipped: an authoritative role that names nobody would revoke it from everyone/,
    );

    const saved = await target.run(['plan', '--out', 'plan.json', '--format', 'json']);
    assert.equal(saved.status, 4, saved.stdout + saved.stderr);
    assert.deepEqual(
      plans(saved)[0]?.blocked.map((change) => change.id),
      ['acme#organization.membership.core', 'acme#organization.roles.Security manager'],
    );

    for (const args of [['apply', '--yes'], applySaved]) {
      const applied = await target.run(args);
      assert.equal(applied.status, 4, applied.stdout + applied.stderr);
      assert.deepEqual(applied.writes, []);
    }
  });

  test('plan --out writes nothing when an owner cannot be planned', async () => {
    const target = twoOwners();
    target.edit((state) => {
      state.failures['GET /orgs/globex/repos'] = 500;
    });
    const run = await target.run(['plan', '--out', 'plan.json']);
    assert.equal(run.status, 5, run.stderr);
    assert.equal(existsSync(join(target.dir, 'plan.json')), false);
    assert.match(run.stderr, /No plan was saved.*globex/);
    assert.doesNotMatch(run.stderr, /Internal error/);
  });

  test('plan --out keeps a plan with unreadable repositories and names them', async () => {
    const target = oneOwner();
    target.edit((state) => {
      state.failures['GET /repos/acme/beta'] = 500;
    });
    const run = await target.run(['plan', '--out', 'plan.json', '--format', 'json']);
    assert.equal(run.status, 4, run.stderr);
    assert.ok(existsSync(join(target.dir, 'plan.json')));
    assert.match(run.stderr, /acme\/beta/);
    assert.match(run.stderr, /Saved plan to plan\.json/);
    assert.equal(plans(run)[0]?.owner, 'acme');
  });

  for (const [name, saved] of [
    ['apply', false],
    ['apply --plan', true],
  ] as const) {
    test(`a failing organization request is reported by ${name}`, async () => {
      const target = oneOwner();
      if (saved) await save(target);
      target.edit((state) => {
        state.failures['PATCH /orgs/acme'] = 422;
      });
      const run = await target.run(saved ? applySaved : ['apply', '--yes']);
      assert.equal(run.status, 5, run.stdout + run.stderr);
      assert.match(run.stdout, /organization\.profile\.description: FAILED/);
      assert.doesNotMatch(run.stdout, /All changes applied/);
    });
  }
});
