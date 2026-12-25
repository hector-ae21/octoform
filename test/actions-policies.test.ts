/** Actions policies of repositories and organizations, planned and applied through the CLI. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeState } from './support/fake-github.js';

type Stored = Record<string, unknown>;

interface Planned {
  key: string;
  from: unknown;
  to: unknown;
  risk?: string;
  blocked?: string;
  blockedCode?: string;
}

function owner(
  repository: Stored[] = [],
  organization: Stored[] = [],
  kind: 'org' | 'user' = 'org',
): FakeOwner {
  return {
    id: 11,
    kind,
    settings: {},
    repos: {
      alpha: {
        settings: { default_branch: 'main' },
        properties: {},
        rulesets: [],
        actionsPolicies: repository,
      },
    },
    properties: {},
    rulesets: [],
    actionsPolicies: organization,
    teams: { platform: { id: 110, name: 'platform', members: {} } },
    roles: [],
  };
}

function target(config: string, held: FakeOwner = owner()): Fixture {
  const made = fixture(config, { acme: held });
  made.edit((state: FakeState) => {
    state.users = { octocat: 600, 'renovate[bot]': 601 };
    state.apps = { dependabot: 700 };
  });
  return made;
}

async function planned(made: Fixture): Promise<Planned[]> {
  const run = await made.run(['plan', '--format', 'json']);
  const { owners } = JSON.parse(run.stdout) as {
    owners: Array<{ result: { changes: Planned[]; blocked: Planned[] } }>;
  };
  return owners.flatMap(({ result }) => [...result.changes, ...result.blocked]);
}

async function applied(made: Fixture): Promise<CliRun> {
  const run = await made.run(['apply', '--yes']);
  assert.equal(run.status, 0, run.stderr + run.stdout);
  return run;
}

const repositoryConfig = (policy: string): string => `version: 1
owners:
  acme:
    defaults:
      actions_policies:
        - ${policy}
`;

const organizationConfig = (policy: string, extra = ''): string => `version: 1
owners:
  acme:
    organization:
      actions_policies:
        - ${policy}
${extra}`;

const stored = (over: Stored = {}): Stored => ({
  id: 7,
  name: 'trusted',
  source_type: 'Repository',
  target: 'actions',
  enforcement: 'active',
  conditions: { workflow_path: { include: ['~ALL'], exclude: [] } },
  rules: [],
  ...over,
});

const everything = `name: trusted
          enforcement: evaluate
          workflows: ['.github/workflows/a.yml', '.github/workflows/b.yml']
          exclude_workflows: ['.github/workflows/legacy.yml']
          allowed_events: [push, pull_request]
          allowed_actors:
            users: [octocat, 'renovate[bot]']
            teams: [platform]
            apps: [dependabot]
            roles: [5]
          require_lockfile: true`;

const heldPolicies = (made: Fixture): Stored[] =>
  made.state().owners.acme?.repos.alpha?.actionsPolicies ?? [];

describe('repository Actions policies', () => {
  test('a new one is created with every declared field and then settled', async () => {
    const made = target(repositoryConfig(everything));

    const [change] = await planned(made);
    assert.equal(change?.key, 'actions_policies.trusted');
    assert.equal(change.from, null);
    assert.equal(change.risk, 'sensitive');

    const run = await applied(made);
    assert.deepEqual(
      run.writes.map(({ method, path, body }) => ({ method, path, body })),
      [
        {
          method: 'POST',
          path: '/repos/acme/alpha/actions/policies',
          body: {
            name: 'trusted',
            enforcement: 'evaluate',
            conditions: {
              workflow_path: {
                include: ['.github/workflows/a.yml', '.github/workflows/b.yml'],
                exclude: ['.github/workflows/legacy.yml'],
              },
            },
            rules: [
              {
                type: 'restrict_action_events',
                parameters: { allowed_events: ['push', 'pull_request'] },
              },
              {
                type: 'restrict_actions_actors',
                parameters: {
                  allowed_actors: [
                    { id: 600, type: 'User' },
                    { id: 601, type: 'Bot' },
                    { id: 110, type: 'Team' },
                    { id: 700, type: 'App' },
                    { id: 5, type: 'RepositoryRole' },
                  ],
                },
              },
              { type: 'require_lockfile' },
            ],
          },
        },
      ],
    );
    assert.deepEqual(await planned(made), []);
  });

  test('a new one with only a name is active and then settled', async () => {
    const made = target(repositoryConfig('name: trusted'));

    const run = await applied(made);

    assert.deepEqual(run.writes[0]?.body, { name: 'trusted', enforcement: 'active' });
    assert.deepEqual(await planned(made), []);
  });

  test('only the declared policies are listed and read', async () => {
    const made = target(
      repositoryConfig('name: trusted'),
      owner([stored(), stored({ id: 8, name: 'other' })]),
    );

    const run = await made.run(['plan', '--format', 'json']);

    const sent = run.requests
      .filter(({ path }) => path.includes('/actions/'))
      .map(({ method, path, query }) => `${method} ${path}${query ?? ''}`);
    assert.deepEqual(sent, [
      'GET /repos/acme/alpha/actions/policies?per_page=100&has_parents=false',
      'GET /repos/acme/alpha/actions/policies/7',
    ]);
  });

  test('a policy that declares none sends no request about them', async () => {
    const made = target(`version: 1
owners:
  acme:
    defaults:
      features: { wiki: false }
`);

    const run = await made.run(['plan', '--format', 'json']);

    assert.ok(run.requests.every(({ path }) => !path.includes('/actions/policies')));
  });

  test('an update keeps the undeclared and unknown rules', async () => {
    const unknown = { type: 'something_new', parameters: { level: 2 } };
    const actors = {
      type: 'restrict_actions_actors',
      parameters: { allowed_actors: [{ id: 3, type: 'IntegrationInstallation' }] },
    };
    const made = target(
      repositoryConfig('{ name: trusted, allowed_events: [push] }'),
      owner([stored({ enforcement: 'disabled', rules: [actors, unknown] })]),
    );

    const [change] = await planned(made);
    assert.equal(change?.risk, 'sensitive');
    assert.match(String(change.to), /IntegrationInstallation 3/u);
    assert.match(String(change.to), /unmanaged rules kept: something_new/u);

    const run = await applied(made);
    assert.deepEqual(run.writes[0]?.body, {
      name: 'trusted',
      enforcement: 'disabled',
      rules: [
        actors,
        unknown,
        { type: 'restrict_action_events', parameters: { allowed_events: ['push'] } },
      ],
    });
    assert.deepEqual(await planned(made), []);
  });

  test('a declared actor list replaces the stored one and shows what goes away', async () => {
    const made = target(
      repositoryConfig('{ name: trusted, allowed_actors: {} }'),
      owner([
        stored({
          rules: [
            {
              type: 'restrict_actions_actors',
              parameters: { allowed_actors: [{ id: 3, type: 'EnterpriseTeam' }] },
            },
          ],
        }),
      ]),
    );

    const [change] = await planned(made);
    assert.match(String(change?.from), /actors: EnterpriseTeam 3/u);
    assert.match(String(change?.to), /actors: nobody/u);

    await applied(made);
    assert.deepEqual(await planned(made), []);
  });

  test('an empty event list is planned as written and described', async () => {
    const made = target(repositoryConfig('{ name: trusted, allowed_events: [] }'));

    const [change] = await planned(made);
    assert.match(String(change?.to), /no events/u);

    await applied(made);
    assert.deepEqual(await planned(made), []);
  });

  test('require_lockfile false removes the rule and null leaves it', async () => {
    const lockfile = { rules: [{ type: 'require_lockfile' }] };
    const kept = target(
      repositoryConfig('{ name: trusted, require_lockfile: null }'),
      owner([stored(lockfile)]),
    );
    assert.deepEqual(await planned(kept), []);

    const made = target(
      repositoryConfig('{ name: trusted, require_lockfile: false }'),
      owner([stored(lockfile)]),
    );
    await applied(made);
    assert.deepEqual(heldPolicies(made)[0]?.rules, []);
    assert.deepEqual(await planned(made), []);
  });

  test('an inherited policy of the same name is ignored', async () => {
    const made = target(
      repositoryConfig('name: trusted'),
      owner([], [stored({ source_type: 'Organization' })]),
    );

    const [change] = await planned(made);

    assert.equal(change?.from, null);
  });

  test('an unknown user, team or app blocks the policy', async () => {
    const made = target(repositoryConfig('{ name: trusted, allowed_actors: { teams: [ghosts] } }'));

    const [change] = await planned(made);

    assert.equal(change?.blockedCode, 'reference.not-found');
    assert.match(String(change.blocked), /no team called "ghosts"/u);
  });

  test('a team is blocked on a personal account, and the rest works', async () => {
    const made = target(
      repositoryConfig('{ name: trusted, allowed_actors: { teams: [platform] } }'),
      owner([], [], 'user'),
    );
    const [change] = await planned(made);
    assert.equal(change?.blockedCode, 'unsupported.owner-kind');

    const plain = target(repositoryConfig('name: trusted'), owner([], [], 'user'));
    await applied(plain);
    assert.deepEqual(await planned(plain), []);
  });

  test('a list that cannot be read blocks instead of creating', async () => {
    const made = target(repositoryConfig('name: trusted'));
    made.edit((state) => {
      state.failures = { 'GET /repos/acme/alpha/actions/policies': 500 };
    });

    const [change] = await planned(made);

    assert.match(String(change?.blocked), /could not read the existing Actions policies/u);
    assert.match(String(change?.blockedCode), /^read\./u);
  });

  test('an empty path condition is blocked', async () => {
    const made = target(repositoryConfig('{ name: trusted, workflows: [] }'));

    const [change] = await planned(made);

    assert.equal(change?.blockedCode, 'declaration.invalid');
  });

  test('a refused name is reported with what GitHub said', async () => {
    const made = target(
      repositoryConfig('name: trusted'),
      owner([stored({ source_type: 'Enterprise' })]),
    );

    const run = await made.run(['apply', '--yes']);

    assert.notEqual(run.status, 0);
    assert.match(run.stdout + run.stderr, /Name must be unique/u);
  });

  test('"~ALL" stands alone and is never excluded', async () => {
    for (const policy of [
      "{ name: a, workflows: ['~ALL', x.yml] }",
      "{ name: a, exclude_workflows: ['~ALL'] }",
      '{ name: a, allowed_events: [nothing] }',
      '{ workflows: [x.yml] }',
    ]) {
      const run = await target(repositoryConfig(policy)).run(['plan']);
      assert.notEqual(run.status, 0, policy);
      assert.equal(run.requests.length, 0, policy);
    }
  });
});

describe('organization Actions policies', () => {
  const selections: Array<[string, Stored]> = [
    [
      "{ include: ['~ALL'], exclude: [sandbox], protected: true }",
      { repository_name: { include: ['~ALL'], exclude: ['sandbox'], protected: true } },
    ],
    [
      '{ properties: [{ name: tier, values: [gold] }] }',
      {
        repository_property: {
          include: [{ name: 'tier', property_values: ['gold'], source: 'custom' }],
          exclude: [],
        },
      },
    ],
    [
      '{ exclude_properties: [{ name: visibility, values: [public], source: system }] }',
      {
        repository_property: {
          include: [],
          exclude: [{ name: 'visibility', property_values: ['public'], source: 'system' }],
        },
      },
    ],
  ];

  for (const [selection, conditions] of selections) {
    test(`selects repositories by ${selection}`, async () => {
      const made = target(
        organizationConfig(`{ name: trusted, allowed_events: [push], repositories: ${selection} }`),
      );

      const run = await applied(made);

      assert.equal(run.writes[0]?.path, '/orgs/acme/actions/policies');
      assert.deepEqual((run.writes[0]?.body as Stored).conditions, conditions);
      assert.deepEqual(await planned(made), []);
    });
  }

  test('a selection by id is replaced by the declared one', async () => {
    const made = target(
      organizationConfig("{ name: trusted, repositories: { include: ['~ALL'] } }"),
      owner(
        [],
        [
          stored({
            source_type: 'Organization',
            conditions: {
              repository_id: { repository_ids: [1, 2] },
              workflow_path: { include: ['x.yml'], exclude: [] },
            },
          }),
        ],
      ),
    );

    const [change] = await planned(made);
    assert.match(String(change?.from), /repositories by id: 1, 2/u);

    const run = await applied(made);
    assert.deepEqual(run.writes[0]?.body, {
      name: 'trusted',
      enforcement: 'active',
      conditions: { repository_name: { include: ['~ALL'], exclude: [] } },
    });
    assert.deepEqual(await planned(made), []);
  });

  test('a policy without a repository selection is blocked', async () => {
    const made = target(organizationConfig('name: trusted'));

    const [change] = await planned(made);

    assert.equal(change?.blockedCode, 'declaration.invalid');
  });

  test('allows a team the same run creates', async () => {
    const made = target(
      organizationConfig(
        "{ name: trusted, repositories: { include: ['~ALL'] }, allowed_actors: { teams: [release] } }",
        `      teams:
        release: { name: release }
`,
      ),
    );

    const run = await applied(made);

    const policy = run.writes.find(({ path }) => path === '/orgs/acme/actions/policies');
    const team = made.state().owners.acme?.teams.release;
    assert.deepEqual((policy?.body as Stored).rules, [
      {
        type: 'restrict_actions_actors',
        parameters: { allowed_actors: [{ id: team?.id, type: 'Team' }] },
      },
    ]);
    assert.deepEqual(await planned(made), []);
  });

  test('is blocked on a personal account', async () => {
    const made = target(
      organizationConfig("{ name: trusted, repositories: { include: ['~ALL'] } }"),
      owner([], [], 'user'),
    );

    const [change] = await planned(made);

    assert.equal(change?.key, 'organization.actions_policies.trusted');
    assert.equal(change.blockedCode, 'unsupported.owner-kind');
  });

  test('a list that cannot be read blocks instead of creating', async () => {
    const made = target(
      organizationConfig("{ name: trusted, repositories: { include: ['~ALL'] } }"),
    );
    made.edit((state) => {
      state.failures = { 'GET /orgs/acme/actions/policies': 500 };
    });

    const [change] = await planned(made);

    assert.match(String(change?.blocked), /could not read the existing organization Actions/u);
  });
});
