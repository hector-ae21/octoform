/** The Actions configuration of an organization: what is planned, refused, blocked and sent. */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { planOrganization } from '../src/core/organization.js';
import { applyResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import type {
  Change,
  OrganizationActionsPolicy,
  OrganizationState,
  OwnerKind,
} from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';
import { stubClient } from './support/resource-stubs.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-organization-actions-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let files = 0;

function load(actions: string): void {
  const path = join(dir, `${files++}.yml`);
  writeFileSync(path, `owner: acme\norganization:\n  actions: ${actions}\n`, 'utf8');
  loadConfig(path);
}

const planned = (
  actions: OrganizationActionsPolicy,
  observed: OrganizationState,
  kind: OwnerKind = 'org',
): Change[] => planOrganization('acme', kind, observed, { actions });

const summary = (changes: Change[]): Array<[string, unknown, unknown]> =>
  changes.map((change) => [
    change.key.slice('organization.actions.'.length),
    change.from,
    change.to,
  ]);

const group = {
  id: 1,
  name: 'Default',
  visibility: 'all',
  default: true,
  inherited: false,
  allows_public_repositories: false,
  restricted_to_workflows: false,
  selected_workflows: [],
  workflow_restrictions_read_only: false,
};

const selecting = {
  actionsEndpoints: {
    permissions: { enabled_repositories: 'selected', allowed_actions: 'all' },
  },
  actionsRepositories: { repositories: [{ id: 2, name: 'Api' }] },
};

describe('planning organization Actions', () => {
  test('compares selected repositories by id, without regard to case', () => {
    const changes = planned(
      { enabled_repositories: 'selected', repositories: ['api'] },
      { ...selecting, actionsRepositoryIds: { api: { id: 2 } } },
    );

    assert.deepEqual(changes, []);
  });

  test('blocks an unknown repository and names it', () => {
    const [change] = planned(
      { enabled_repositories: 'selected', repositories: ['api', 'ghost'] },
      {
        ...selecting,
        actionsRepositoryIds: {
          api: { id: 2 },
          ghost: { problem: 'there is no repository "ghost" in acme' },
        },
      },
    );

    assert.match(change?.blocked ?? '', /no repository "ghost"/);
    assert.equal(change?.risk, 'sensitive');
  });

  test('makes the list wait for the setting it needs', () => {
    const changes = planned(
      { enabled_repositories: 'selected', repositories: ['api'] },
      {
        actionsEndpoints: { permissions: { enabled_repositories: 'all' } },
        actionsRepositoryIds: { api: { id: 2 } },
      },
    );

    assert.deepEqual(changes[1]?.prerequisites, ['acme#organization.actions.enabled_repositories']);
  });

  test('blocks what a disabled organization would not be sent', () => {
    const state = { actionsEndpoints: { permissions: { enabled_repositories: 'none' } } };

    const [blocked] = planned({ sha_pinning_required: true }, state);

    assert.match(blocked?.blocked ?? '', /disabled for every repository/);
    assert.deepEqual(
      summary(planned({ enabled_repositories: 'none', sha_pinning_required: true }, state)),
      [],
    );
  });

  test('keeps the default runner group, and lifting a restriction is destructive', () => {
    const changes = planned(
      { runner_groups: { default: { mode: 'absent' }, build: { workflows: [] } } },
      {
        actionsRunnerGroups: [
          group,
          {
            ...group,
            id: 2,
            name: 'build',
            default: false,
            restricted_to_workflows: true,
            selected_workflows: ['a'],
          },
        ],
      },
    );

    assert.equal(changes[0]?.blocked, 'the default runner group cannot be removed');
    assert.equal(changes[1]?.risk, 'destructive');
  });

  test('blocks a read-only restriction apart from the other settings', () => {
    const changes = planned(
      { runner_groups: { default: { workflows: ['a'], allows_public_repositories: true } } },
      { actionsRunnerGroups: [{ ...group, workflow_restrictions_read_only: true }] },
    );

    assert.deepEqual(
      changes.map((change) => [change.key.split('.').at(-1), Boolean(change.blocked)]),
      [
        ['workflows', true],
        ['default', false],
      ],
    );
  });

  test('needs a visibility to create a variable', () => {
    const [change] = planned({ variables: { REGION: 'eu' } }, { actionsVariables: [] });

    assert.match(change?.blocked ?? '', /declare visibility/);
  });

  test('updates a value alone, keeping who can use it', () => {
    const [change] = planned(
      { variables: { region: 'eu' } },
      { actionsVariables: [{ name: 'REGION', value: 'us', visibility: 'private' }] },
    );

    assert.deepEqual(change && 'payload' in change ? change.payload : undefined, {
      kind: 'variable',
      name: 'REGION',
      body: { value: 'eu' },
    });
  });

  test('leaves a property the enterprise added', () => {
    const changes = planned(
      { oidc_subject: { properties: [] } },
      { actionsOidcProperties: [{ name: 'tier', inherited: true }] },
    );

    assert.deepEqual(changes, []);
  });

  test('blocks every key on a personal account', () => {
    const changes = planned(
      { retention_days: 5, variables: { OLD: { mode: 'absent' } } },
      {},
      'user',
    );

    assert.equal(changes.length, 2);
    for (const change of changes) assert.match(change.blocked ?? '', /personal account/);
  });
});

describe('loading organization Actions', () => {
  for (const [written, message] of [
    ['{ repositories: [api] }', /without "enabled_repositories: selected"/],
    [
      '{ self_hosted_runners: { repositories: [api] } }',
      /without "self_hosted_runners.enabled_repositories: selected"/,
    ],
    ['{ selected_actions: { verified: true } }', /"allowed_actions" unset/],
    ['{ runner_groups: { a: { visibility: all, repositories: [x] } } }', /visibility: all/],
    ['{ variables: { A: { value: x, visibility: selected } } }', /without "repositories"/],
    ['{ variables: { A: { value: x, visibility: none } } }', /all, private, selected/],
    ['{ variables: { GITHUB_A: x } }', /not a variable name/],
    ['{ runner_groups: { a: {}, A: {} } }', /one name/],
    ['{ enabled_repositories: selected, repositories: [api, API] }', /one name/],
    ['{ enabled_repositories: selected, repositories: [acme/api] }', /without their owner/],
    ['{ retention_days: 0 }', /at least 1/],
  ] as const) {
    test(`refuses ${written}`, () => {
      assert.throws(() => load(written), message);
    });
  }
});

describe('writing organization Actions', () => {
  for (const [message, outcome] of [
    ['Upgrade your plan to use runner groups', 'blocked'],
    ['Resource not accessible by personal access token', 'failed'],
  ] as const) {
    test(`403 "${message}" is ${outcome}`, async () => {
      const changes = planned(
        { runner_groups: { build: { visibility: 'all' } } },
        { actionsRunnerGroups: [] },
      );
      const client = stubClient();
      client.octokit.request = (async () => {
        throw Object.assign(new Error(message), { status: 403 });
      }) as unknown as typeof client.octokit.request;

      const [result] = await applyResources(
        RESOURCES,
        'organization',
        { write: () => ({ octokit: client.octokit, owner: 'acme' }) },
        changes,
      );

      assert.equal(result?.outcome, outcome);
    });
  }
});

const organization = (over: Partial<FakeOwner> = {}): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: {},
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
  ...over,
});

describe('organization Actions through the CLI', () => {
  const config = `owner: acme
organization:
  actions:
    retention_days: 5
    runner_groups: { build: { visibility: all } }
    variables: { REGION: { value: eu, visibility: all } }
`;

  test('blocks, and writes nothing, when the endpoints cannot be read', async () => {
    const target = fixture(config, { acme: organization() });
    target.edit((state) => {
      for (const route of [
        'permissions/artifact-and-log-retention',
        'runner-groups',
        'variables',
      ]) {
        state.failures[`GET /orgs/acme/actions/${route}`] = 403;
      }
    });

    const applied = await target.run(['apply', '--yes']);

    assert.deepEqual(applied.writes, []);
    assert.match(applied.stdout, /3 change\(s\) are blocked/);
  });

  test('applies a saved plan and then plans nothing', async () => {
    const target = fixture(config, { acme: organization() });

    await target.run(['plan', '--out', 'plan.json']);
    const applied = await target.run(['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.equal(applied.writes.length, 3);
    assert.deepEqual((await target.run(['apply', '--yes'])).writes, []);
  });
});

describe('a switch to selected repositories whose list is blocked', () => {
  const ghost = { actionsRepositoryIds: { ghost: { problem: 'there is no repository "ghost"' } } };
  const outcome = (changes: Change[]): Array<[string, unknown]> =>
    changes.map((change) => [change.key.slice('organization.actions.'.length), change.blockedCode]);

  test('is blocked for Actions', () => {
    const changes = planned(
      { enabled_repositories: 'selected', repositories: ['ghost'] },
      { actionsEndpoints: { permissions: { enabled_repositories: 'all' } }, ...ghost },
    );

    assert.deepEqual(outcome(changes), [
      ['enabled_repositories', 'dependency.blocked'],
      ['repositories', 'reference.not-found'],
    ]);
  });

  test('is blocked for self-hosted runners', () => {
    const changes = planned(
      {
        self_hosted_runners: { enabled_repositories: 'selected', repositories: ['ghost'] },
      },
      {
        actionsEndpoints: {
          permissions: { enabled_repositories: 'all' },
          self_hosted_runners: { enabled_repositories: 'all' },
        },
        ...ghost,
      },
    );

    assert.deepEqual(outcome(changes), [
      ['self_hosted_runners.enabled_repositories', 'dependency.blocked'],
      ['self_hosted_runners.repositories', 'reference.not-found'],
    ]);
  });

  test('is blocked for a runner group', () => {
    const changes = planned(
      { runner_groups: { default: { visibility: 'selected', repositories: ['ghost'] } } },
      { actionsRunnerGroups: [group], ...ghost },
    );

    assert.deepEqual(outcome(changes), [
      ['runner_groups.default', 'dependency.blocked'],
      ['runner_groups.default.repositories', 'reference.not-found'],
    ]);
  });
});

test('a null visibility of a variable is not managed', () => {
  const unmanaged = null as unknown as undefined;

  assert.deepEqual(
    planned(
      { variables: { REGION: { value: 'eu', visibility: unmanaged } } },
      { actionsVariables: [{ name: 'REGION', value: 'eu', visibility: 'all' }] },
    ),
    [],
  );
  const [created] = planned(
    { variables: { REGION: { value: 'eu', visibility: unmanaged } } },
    { actionsVariables: [] },
  );
  assert.match(created?.blocked ?? '', /declare visibility/);
});

test('a null visibility of a secret is not managed', () => {
  const changes = planned(
    {
      secrets: {
        NPM: { from_env: 'OCTOFORM_SECRET_NPM', visibility: null as unknown as undefined },
      },
    },
    {
      actionsSecrets: [{ name: 'NPM', updated_at: '2019-01-01T00:00:00Z', visibility: 'all' }],
    },
  );

  assert.deepEqual(changes, []);
});
