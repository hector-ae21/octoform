/** Declaring, planning and applying the Copilot code review settings. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeCopilotRunner, FakeOwner } from './support/fake-github.js';

const SETTINGS = '/orgs/acme/copilot/code-review/settings';
const RUNNER = '/orgs/acme/copilot/code-review/runner';
const REPOSITORY = '/repos/acme/api/copilot/code-review/settings';

const config = (organization: string, repository = 'effort: inherit'): string => `version: 1
owners:
  acme:
    organization:
      copilot:
        code_review: { ${organization} }
    defaults:
      copilot:
        code_review: { ${repository} }
`;

const inherited: FakeCopilotRunner = {
  runner_type: 'labeled',
  runner_labels: ['GPU'],
  runner_group_name: 'review',
  allow_repository_customization: true,
  configured_by: 'coding_agent',
};

const account = (
  declared: string,
  { editable = true, runner = inherited, kind = 'org' as FakeOwner['kind'] } = {},
): Fixture =>
  fixture(declared, {
    acme: {
      id: 11,
      kind,
      settings: {},
      repos: {
        api: {
          settings: {},
          properties: {},
          rulesets: [],
          copilotCodeReview: {
            review_effort: { configured: 'high', effective: 'high' },
            available_review_efforts: ['low', 'high'],
            severity_filter: 'no_filter',
            custom_instructions_enabled: true,
            mcp_enabled: false,
            cross_repo_context_enabled: false,
          },
        },
      },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      copilotEffort: {
        default_review_effort: {
          configured: null,
          effective: 'low',
          editable,
          managed_by: 'enterprise',
        },
        available_review_efforts: ['low', 'high'],
      },
      copilotRunner: { ...runner },
    },
  });

interface Planned {
  key: string;
  risk: string;
  blocked?: string;
  blockedCode?: string;
  warning?: string;
  warningCode?: string;
}

async function planned(github: Fixture): Promise<{ changes: Planned[]; blocked: Planned[] }> {
  const result = await github.run(['plan', '--format', 'json']);
  const [owner] = (
    JSON.parse(result.stdout) as {
      owners: Array<{ result: { changes: Planned[]; blocked: Planned[] } }>;
    }
  ).owners;
  assert.ok(owner, result.stdout + result.stderr);
  return owner.result;
}

const sent = (result: CliRun): Array<[string, unknown]> =>
  result.writes.map((request) => [`${request.method} ${request.path}`, request.body]);

test('declared settings are written, and then nothing is left', async () => {
  const github = account(
    config(
      'default_effort: high, runner: { allow_repository_customization: false }',
      'effort: inherit, mcp: true, severity_filter: no_filter',
    ),
  );
  const result = await github.run(['apply', '--yes']);

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(
    new Map(sent(result)),
    new Map<string, unknown>([
      [`PATCH ${SETTINGS}`, { default_review_effort: 'high' }],
      [
        `PUT ${RUNNER}`,
        {
          runner_type: 'labeled',
          runner_labels: ['GPU'],
          runner_group_name: 'review',
          allow_repository_customization: false,
        },
      ],
      [`PATCH ${REPOSITORY}`, { review_effort: 'inherit', mcp_enabled: true }],
    ]),
  );

  const again = await github.run(['plan']);
  assert.equal(again.status, 0, again.stdout + again.stderr);
});

test('an inherited runner with the declared values is left as inherited', async () => {
  const github = account(
    config('runner: { type: labeled, labels: [gpu], group: review }', 'effort: high'),
  );
  const { changes, blocked } = await planned(github);

  assert.deepEqual([...changes, ...blocked], []);
});

test('a runner made standard is sent without labels or group', async () => {
  const github = account(config('runner: { type: standard }'));
  const result = await github.run(['apply', '--yes']);

  assert.deepEqual(new Map(sent(result)).get(`PUT ${RUNNER}`), {
    runner_type: 'standard',
    allow_repository_customization: true,
  });
});

test('a write that replaces an inherited runner or drops its labels says so', async () => {
  const warnings = async (declared: string, runner: FakeCopilotRunner): Promise<string[]> =>
    (await planned(account(config(declared), { runner }))).changes
      .filter(({ key }) => key.startsWith('organization.'))
      .map(({ warningCode, warning }) => `${warningCode ?? ''} ${warning ?? ''}`);
  const own: FakeCopilotRunner = { ...inherited, configured_by: 'code_review' };

  const [replaced] = await warnings('runner: { allow_repository_customization: false }', inherited);
  assert.match(String(replaced), /^copilot\.runner-replaced .*inherited/u);
  const [dropped] = await warnings('runner: { type: standard }', own);
  assert.match(String(dropped), /^copilot\.runner-replaced .*stored ones are dropped/u);
  assert.deepEqual(await warnings('runner: { allow_repository_customization: false }', own), [' ']);
});

test('turning on what widens the review is sensitive, turning it off is not', async () => {
  const on = await planned(account(config('default_effort: inherit', 'mcp: true')));
  assert.deepEqual(
    on.changes.map(({ key, risk }) => [key, risk]),
    [['copilot.code_review.mcp', 'sensitive']],
  );

  const off = await planned(
    account(config('default_effort: inherit', 'custom_instructions: false')),
  );
  assert.deepEqual(
    off.changes.map(({ risk }) => risk),
    ['normal'],
  );
});

test('an effort that is not offered or not editable blocks its change', async () => {
  const unoffered = await planned(account(config('default_effort: max', 'effort: max')));
  assert.deepEqual(unoffered.blocked.map(({ key, blockedCode }) => [key, blockedCode]).sort(), [
    ['copilot.code_review.effort', 'unsupported.value'],
    ['organization.copilot.code_review.default_effort', 'unsupported.value'],
  ]);
  assert.match(String(unoffered.blocked[0]?.blocked), /low, high/u);

  const fixed = await planned(account(config('default_effort: high'), { editable: false }));
  const [refused] = fixed.blocked;
  assert.equal(refused?.blockedCode, 'unsupported.enforced');
  assert.match(String(refused?.blocked), /enterprise/u);
});

test('a conflict on the default effort names who manages it', async () => {
  const github = account(config('default_effort: high'));
  github.edit((state) => {
    state.failures = { [`PATCH ${SETTINGS}`]: 409 };
  });
  const result = await github.run(['apply', '--yes']);

  assert.equal(result.status, 4, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /enterprise manages the default review effort/u);
});

test('a standard runner given labels without a type is blocked', async () => {
  const standard = await planned(
    account(config('runner: { labels: [gpu] }'), {
      runner: { ...inherited, runner_type: 'standard', runner_labels: [] },
    }),
  );
  assert.deepEqual(
    standard.blocked.map(({ blockedCode }) => blockedCode),
    ['declaration.missing'],
  );
});

test('what cannot be read is blocked with why', async () => {
  const github = account(config('default_effort: high, runner: { type: standard }', 'mcp: true'));
  github.edit((state) => {
    state.failures = {
      [`GET ${REPOSITORY}`]: 404,
      [`GET ${SETTINGS}`]: 403,
      [`GET ${RUNNER}`]: 404,
    };
  });
  const { changes, blocked } = await planned(github);

  assert.deepEqual(
    changes.filter(({ blocked: reason }) => !reason),
    [],
  );
  assert.deepEqual(blocked.map(({ blockedCode }) => blockedCode).sort(), [
    'read.forbidden',
    'read.not-found',
    'read.not-found',
  ]);
  for (const { blocked: reason } of blocked) {
    assert.match(String(reason), /Copilot code review is not available/u);
  }

  github.edit((state) => {
    state.noScopes = true;
  });
  const appToken = await planned(github);
  assert.match(
    String(appToken.blocked.find(({ blockedCode }) => blockedCode === 'read.forbidden')?.blocked),
    /no GitHub App or fine-grained token/u,
  );
});

test('a personal account has no organization settings', async () => {
  const { blocked } = await planned(account(config('default_effort: high'), { kind: 'user' }));

  assert.deepEqual(
    blocked.map(({ key, blockedCode }) => [key, blockedCode]),
    [['organization.copilot.code_review.default_effort', 'unsupported.owner-kind']],
  );
});

for (const [declared, problem] of [
  [
    'organization: { copilot: { code_review: { runner: { type: labeled } } } }',
    /without "labels" or "group"/u,
  ],
  [
    'organization: { copilot: { code_review: { runner: { type: standard, group: a } } } }',
    /only a labeled runner/u,
  ],
  [
    'organization: { copilot: { code_review: { runner: { type: labeled, labels: [a, A] } } } }',
    /runner\.labels/u,
  ],
  ['organization: { copilot: { code_review: { runner: { group: "" } } } }', /empty "group"/u],
  ['organization: { copilot: { code_review: { runner: { labels: [] } } } }', /empty "labels"/u],
  ['organization: { copilot: { code_review: { runner: { labels: [""] } } } }', /empty "labels"/u],
  ['defaults: { copilot: { code_review: { severity_filter: high } } }', /severity_filter/u],
  ['defaults: { copilot: { code_review: { enabled: true } } }', /enabled/u],
] as const) {
  test(`${declared} is refused when it loads`, () => {
    const path = join(mkdtempSync(join(tmpdir(), 'octoform-copilot-')), 'octoform.yml');
    writeFileSync(path, `version: 1\nowners:\n  acme:\n    ${declared}\n`, 'utf8');

    assert.throws(() => loadConfig(path), problem);
  });
}
