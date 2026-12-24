/** The Actions configuration of a repository: what is planned, refused, blocked and sent. */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import type { Octokit } from '@octokit/rest';
import { loadConfig } from '../src/config/resolve.js';
import { planRepo } from '../src/core/plan.js';
import { applyRepoChanges } from '../src/github/apply.js';
import { observeResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import type { ActionsPolicy, Change, RepoDetail, RepoStructure } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';
import { OPTIONS, REPOSITORY, stubClient } from './support/resource-stubs.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-actions-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let files = 0;

function load(yaml: string): ReturnType<typeof loadConfig> {
  const path = join(dir, `${files++}.yml`);
  writeFileSync(path, yaml, 'utf8');
  return loadConfig(path);
}

const planned = (
  actions: ActionsPolicy,
  structure: RepoStructure,
  over: Partial<RepoDetail> = {},
): Change[] =>
  planRepo('acme', { ...REPOSITORY, ...over, structure }, { actions }, OPTIONS).filter((change) =>
    change.key.startsWith('actions.'),
  );

const summary = (changes: Change[]): Array<[string, unknown, unknown]> =>
  changes.map((change) => [change.key.slice('actions.'.length), change.from, change.to]);

describe('planning Actions', () => {
  test('plans only the keys that are written, and nothing for what already matches', () => {
    const changes = planned(
      { sha_pinning_required: true, workflow_permissions: { default: 'read' }, enabled: null },
      {
        actionsPermissions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
        actionsWorkflow: {
          default_workflow_permissions: 'read',
          can_approve_pull_request_reviews: true,
        },
      },
    );

    assert.deepEqual(summary(changes), [['sha_pinning_required', false, true]]);
    assert.equal(changes[0]?.risk, 'sensitive');
  });

  test('compares patterns as a set and claims in order', () => {
    const changes = planned(
      {
        allowed_actions: 'selected',
        selected_actions: { patterns: ['b/*', 'a/*'] },
        oidc_subject: { claims: ['repo', 'context'] },
      },
      {
        actionsPermissions: { enabled: true, allowed_actions: 'selected' },
        actionsSelected: { patterns_allowed: ['a/*', 'b/*'] },
        actionsOidc: { use_default: false, include_claim_keys: ['context', 'repo'] },
      },
    );

    assert.deepEqual(
      changes.map((change) => change.key),
      ['actions.oidc_subject.claims'],
    );
  });

  test('rates retention and cache limits as routine', () => {
    const changes = planned(
      { retention_days: 10, cache: { size_gb: 5, retention_days: 3 } },
      {
        actionsRetention: { days: 90, maximum_allowed_days: 90 },
        actionsCacheRetention: { max_cache_retention_days: 7 },
        actionsCacheStorage: {},
      },
    );

    assert.deepEqual(
      changes.map((change) => change.risk),
      ['normal', 'normal', 'normal'],
    );
  });

  test('matches variables by name without case', () => {
    const changes = planned(
      { variables: { region: 'eu', Same: { value: 'x' }, gone: { mode: 'absent' }, new: '1' } },
      {
        actionsVariables: [
          { name: 'REGION', value: 'us' },
          { name: 'SAME', value: 'x' },
          { name: 'GONE', value: 'y' },
        ],
      },
    );

    assert.deepEqual(summary(changes), [
      ['variables.region', 'us', 'eu'],
      ['variables.gone', 'y', null],
      ['variables.new', null, '1'],
    ]);
    assert.deepEqual(
      changes.map((change) => change.risk),
      ['normal', 'destructive', 'normal'],
    );
  });

  test('blocks what a public repository is not offered', () => {
    const changes = planned(
      { access_level: 'user', fork_pull_requests: { private: { run_workflows: true } } },
      {},
    );

    assert.equal(changes.length, 2);
    for (const change of changes) assert.match(change.blocked ?? '', /private and internal/);
  });

  test('blocks a retention longer than the repository allows', () => {
    const [change] = planned(
      { retention_days: 400 },
      { actionsRetention: { days: 90, maximum_allowed_days: 90 } },
    );

    assert.equal(change?.blocked, 'this repository allows at most 90 days');
  });

  test('blocks what a disabled repository would not be sent, and drops it when disabling', () => {
    const disabled = { actionsPermissions: { enabled: false } };

    const [blocked] = planned({ sha_pinning_required: true }, disabled);
    assert.match(blocked?.blocked ?? '', /actions.enabled: true/);

    const changes = planned(
      { enabled: false, sha_pinning_required: true },
      { actionsPermissions: { enabled: true, sha_pinning_required: false } },
    );
    assert.deepEqual(summary(changes), [['enabled', true, false]]);
  });

  test('blocks a selection when the resolved policy does not ask for one', () => {
    const [change] = planned(
      { selected_actions: { verified: true } },
      { actionsPermissions: { enabled: true, allowed_actions: 'selected' } },
    );

    assert.match(change?.blocked ?? '', /allowed_actions: selected/);
  });

  test('blocks claims while the default subject stays in use', () => {
    const [change] = planned(
      { oidc_subject: { claims: ['repo'] } },
      { actionsOidc: { use_default: true } },
    );

    assert.match(change?.blocked ?? '', /use_default: false/);
  });

  test('makes a selection wait for the change that allows it', () => {
    const changes = planned(
      { allowed_actions: 'selected', selected_actions: { verified: true } },
      { actionsPermissions: { enabled: true, allowed_actions: 'all' } },
    );

    assert.deepEqual(changes[1]?.prerequisites, [changes[0]?.id]);
  });

  test('reads only the endpoints that hold a declared key', async () => {
    const client = stubClient();
    await observeResources(
      RESOURCES,
      'repository',
      { actions: { cache: { size_gb: 5 }, access_level: 'none' } },
      { octokit: client.octokit, owner: 'acme', repo: REPOSITORY },
    );

    assert.deepEqual(
      client.calls.map((call) => call.route),
      ['GET /repos/{owner}/{repo}/actions/cache/storage-limit'],
    );
  });
});

describe('refusing an Actions configuration', () => {
  const file = (actions: string): string => `owner: acme\ndefaults:\n  actions:\n${actions}\n`;

  for (const [title, actions, message] of [
    [
      'a quoted number of days',
      `{ retention_days: '30' }`,
      /retention_days" must be a whole number/,
    ],
    ['a fraction of a day', `{ cache: { retention_days: 1.5 } }`, /must be a whole number/],
    ['a size of zero', `{ cache: { size_gb: 0 } }`, /of at least 1/],
    ['a quoted switch', `{ enabled: 'yes' }`, /enabled" must be true or false/],
    ['a number as a switch', `{ oidc_subject: { immutable: 1 } }`, /must be true or false/],
  ] as const) {
    test(title, () => {
      assert.throws(() => load(`owner: acme\ndefaults:\n  actions: ${actions}\n`), message);
    });
  }

  test('not null, which stops managing a typed key', () => {
    assert.doesNotThrow(() => load(file(`    enabled: null\n    retention_days: null`)));
  });

  for (const value of ['1.10', 'true']) {
    test(`an unquoted ${value} as a variable asks for quotes`, () => {
      assert.throws(() => load(file(`    variables: { A: ${value} }`)), /quotes/);
      assert.throws(() => load(file(`    variables: { A: { value: ${value} } }`)), /quotes/);
    });
  }

  for (const [title, variables, message] of [
    ['a name starting with a digit', `{ 1A: 'x' }`, /not a variable name/],
    ['a reserved prefix', `{ github_token: 'x' }`, /not a variable name/],
    ['an unknown key', `{ A: { valeu: 'x' } }`, /unknown key "valeu"/],
    ['an entry with nothing to set', `{ A: {} }`, /needs a "value"/],
    ['two spellings of one name', `{ A: 'x', a: 'y' }`, /one name to GitHub/],
  ] as const) {
    test(title, () => {
      assert.throws(() => load(file(`    variables: ${variables}`)), message);
    });
  }

  test('a credential-shaped variable value, without repeating it', () => {
    const token = `ghp_${'a'.repeat(36)}`;

    assert.throws(
      () => load(file(`    variables: { A: '${token}' }`)),
      (error: Error) =>
        /defaults\.actions\.variables\.A/.test(error.message) && !error.message.includes(token),
    );
  });

  test('a selection that resolves beside another allowed_actions', () => {
    assert.throws(
      () =>
        load(`owner: acme
defaults:
  actions: { allowed_actions: selected, selected_actions: { verified: true } }
types:
  tool:
    actions: { allowed_actions: local_only }
`),
      /"types\.tool" resolves to "actions\.selected_actions" with "actions\.allowed_actions" local_only/,
    );
  });

  test('claims beside the default subject, across layers', () => {
    assert.throws(
      () =>
        load(`owner: acme
defaults:
  actions: { oidc_subject: { claims: [repo] } }
repos:
  api:
    actions: { oidc_subject: { use_default: true } }
`),
      /"repos\.api" resolves to "actions\.oidc_subject\.claims"/,
    );
  });

  test('not a repository entry whose type may supply what it needs', () => {
    assert.doesNotThrow(() =>
      load(`owner: acme
types:
  tool:
    actions: { allowed_actions: selected }
repos:
  api:
    actions: { allowed_actions: selected, selected_actions: { verified: true } }
  web:
    type: tool
    actions: { selected_actions: { verified: true } }
`),
    );
  });
});

describe('a refused Actions write', () => {
  for (const [message, outcome] of [
    ['Actions permissions are set by the organization', 'blocked'],
    ['Disabled by your Enterprise', 'blocked'],
    ['Resource not accessible by personal access token', 'failed'],
  ] as const) {
    test(`403 "${message}" is ${outcome}`, async () => {
      const octokit = {
        request: async () => {
          throw Object.assign(new Error(message), { status: 403 });
        },
      } as unknown as Octokit;
      const changes = planned(
        { sha_pinning_required: true },
        { actionsPermissions: { enabled: true, sha_pinning_required: false } },
      );

      const [result] = await applyRepoChanges(octokit, 'acme', 'thing', changes);

      assert.equal(result?.outcome, outcome);
      assert.match(result?.error ?? '', /403/);
    });
  }
});

function owner(repos: Record<string, Partial<FakeRepository>>): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: Object.fromEntries(
      Object.entries(repos).map(([name, over]) => [
        name,
        {
          settings: { private: true, visibility: 'private' },
          properties: {},
          rulesets: [],
          ...over,
        },
      ]),
    ),
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const config = (actions: ActionsPolicy): string =>
  JSON.stringify({ version: 1, owners: { acme: { defaults: { actions } } } });

async function changesOf(target: ReturnType<typeof fixture>): Promise<Change[]> {
  const run = await target.run(['plan', '--format', 'json']);
  const { owners } = JSON.parse(run.stdout) as {
    owners: Array<{ result: { changes: Change[]; blocked: Change[] } }>;
  };
  const result = owners[0]?.result;
  return [...(result?.changes ?? []), ...(result?.blocked ?? [])];
}

describe('applying Actions', () => {
  test('sends one request for each endpoint, keeping what is not declared', async () => {
    const target = fixture(
      config({
        allowed_actions: 'selected',
        selected_actions: { verified: true },
        workflow_permissions: { can_approve_pull_requests: true },
        fork_pull_requests: { private: { require_approval: true } },
        oidc_subject: { immutable: true },
      }),
      {
        acme: owner({
          api: {
            actions: {
              permissions: { enabled: true, allowed_actions: 'all', sha_pinning_required: true },
              'permissions/selected-actions': { patterns_allowed: ['acme/*'] },
              'oidc/customization/sub': { use_default: false, include_claim_keys: ['repo'] },
            },
          },
        }),
      },
    );

    const applied = await target.run(['apply', '--yes']);
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);

    assert.deepEqual(
      applied.writes.map((write) => [write.path.split('/actions/')[1], write.body]),
      [
        ['permissions', { enabled: true, allowed_actions: 'selected', sha_pinning_required: true }],
        [
          'permissions/selected-actions',
          { github_owned_allowed: false, verified_allowed: true, patterns_allowed: ['acme/*'] },
        ],
        [
          'permissions/workflow',
          { default_workflow_permissions: 'read', can_approve_pull_request_reviews: true },
        ],
        [
          'permissions/fork-pr-workflows-private-repos',
          {
            run_workflows_from_fork_pull_requests: false,
            send_write_tokens_to_workflows: false,
            send_secrets_and_variables: false,
            require_approval_for_fork_pr_workflows: true,
          },
        ],
        [
          'oidc/customization/sub',
          { use_default: false, include_claim_keys: ['repo'], use_immutable_subject: true },
        ],
      ],
    );
    assert.deepEqual(await changesOf(target), []);
  });

  test('writes to the new name of a repository renamed in the same run', async () => {
    const target = fixture(
      JSON.stringify({
        version: 1,
        owners: {
          acme: {
            repos: {
              api: {
                repo: { name: 'service', rename_from: ['api'] },
                actions: {
                  allowed_actions: 'selected',
                  selected_actions: { verified: true },
                  variables: { REGION: 'eu' },
                },
              },
            },
          },
        },
      }),
      { acme: owner({ api: {} }) },
    );

    const applied = await target.run(['apply', '--yes']);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.deepEqual(
      applied.requests
        .slice(applied.requests.findIndex((request) => request.method === 'PATCH') + 1)
        .map((request) => `${request.method} ${request.path}`),
      [
        'PUT /repos/acme/service/actions/permissions',
        'GET /repos/acme/service/actions/permissions/selected-actions',
        'PUT /repos/acme/service/actions/permissions/selected-actions',
        'POST /repos/acme/service/actions/variables',
      ],
    );
  });

  test('applies a saved plan from its file', async () => {
    const target = fixture(
      config({
        allowed_actions: 'selected',
        selected_actions: { patterns: ['acme/*'] },
        retention_days: 30,
        variables: { NEW: '1', CHANGED: '2', OLD: { mode: 'absent' } },
      }),
      {
        acme: owner({
          api: {
            variables: [
              { name: 'CHANGED', value: '1' },
              { name: 'OLD', value: '1' },
            ],
          },
        }),
      },
    );

    const saved = await target.run(['plan', '--out', 'plan.json']);
    assert.ok(saved.status === 1 || saved.status === 0, saved.stdout + saved.stderr);
    const applied = await target.run([
      'apply',
      '--plan',
      'plan.json',
      '--yes',
      '--allow-destructive',
    ]);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.equal(applied.writes.length, 6);
    assert.deepEqual(await changesOf(target), []);
  });

  test('reads every page of variables', async () => {
    const variables = Array.from({ length: 45 }, (_unused, index) => ({
      name: `V${index}`,
      value: 'x',
    }));
    const target = fixture(config({ variables: { V44: 'x' } }), {
      acme: owner({ api: { variables } }),
    });

    assert.deepEqual(await changesOf(target), []);
  });

  test('reports a setting the organization fixes as blocked, and what waits for it', async () => {
    const target = fixture(
      config({
        allowed_actions: 'selected',
        selected_actions: { verified: true },
        workflow_permissions: { default: 'write' },
      }),
      { acme: owner({ api: {} }) },
    );
    target.edit((state) => {
      state.failures['PUT /repos/acme/api/actions/permissions'] = 409;
    });

    const applied = await target.run(['apply', '--yes', '--format', 'json']);

    assert.equal(applied.status, 4, applied.stdout + applied.stderr);
    assert.deepEqual(
      applied.writes.map((write) => write.path.split('/actions/')[1]),
      ['permissions', 'permissions/workflow'],
    );
    assert.match(applied.stdout, /does not let this repository set it: 409/);
  });

  test('blocks, and writes nothing, when an endpoint cannot be read', async () => {
    const target = fixture(config({ retention_days: 10, variables: { A: 'x' } }), {
      acme: owner({ api: {} }),
    });
    target.edit((state) => {
      state.failures['GET /repos/acme/api/actions/permissions/artifact-and-log-retention'] = 403;
      state.failures['GET /repos/acme/api/actions/variables'] = 403;
    });

    const changes = await changesOf(target);
    assert.equal(changes.length, 2);
    for (const change of changes) assert.match(change.blocked ?? '', /could not read/);

    const applied = await target.run(['apply', '--yes']);
    assert.deepEqual(applied.writes, []);
  });
});
