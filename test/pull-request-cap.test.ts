/** Declaring, planning and applying the pull request creation cap. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

const CAP = '/repos/acme/api/interaction-limits/pulls/creation-cap';
const BYPASS = '/repos/acme/api/interaction-limits/pulls/bypass-list';
const ORGANIZATION_CAP = '/orgs/acme/interaction-limits/pulls/creation-cap';

const config = (repository: string, organization?: string): string => `version: 1
owners:
  acme:
${organization ? `    organization:\n      interactions:\n        pull_request_cap: { ${organization} }\n` : ''}    defaults:
      interactions:
        pull_request_cap: { ${repository} }
`;

const account = (
  declared: string,
  { bypass = ['ada', 'old'], enabled = false, kind = 'org' as FakeOwner['kind'] } = {},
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
          pullRequestCap: { enabled, max_open_pull_requests: 10, include_drafts: false },
          pullRequestCapBypass: bypass,
        },
      },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      pullRequestCap: { enabled, max_open_pull_requests: 10, include_drafts: false },
    },
  });

interface Planned {
  key: string;
  risk: string;
  warningCode?: string;
  blockedCode?: string;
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

test('the cap and the bypass list are written, and then nothing is left', async () => {
  const github = account(
    config('enabled: true, max_open: 3, bypass: [Ada, eli]', 'include_drafts: true'),
  );
  const result = await github.run(['apply', '--yes']);

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(sent(result), [
    [`PATCH ${ORGANIZATION_CAP}`, { enabled: false, include_drafts: true }],
    [`PATCH ${CAP}`, { enabled: true, max_open_pull_requests: 3 }],
    [`PUT ${BYPASS}`, { users: ['eli'] }],
    [`DELETE ${BYPASS}`, { users: ['old'] }],
  ]);

  const again = await github.run(['plan']);
  assert.equal(again.status, 0, again.stdout + again.stderr);
});

test('a full bypass list is emptied before it is added to', async () => {
  const full = Array.from({ length: 100 }, (_, index) => `user${index}`);
  const declared = [...full.slice(1), 'eli'];
  const github = account(config(`bypass: [${declared.join(', ')}]`), { bypass: full });
  const result = await github.run(['apply', '--yes']);

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(sent(result), [
    [`DELETE ${BYPASS}`, { users: ['user0'] }],
    [`PUT ${BYPASS}`, { users: ['eli'] }],
  ]);
});

test('turning the cap off and adding to the bypass list are sensitive', async () => {
  const off = await planned(account(config('enabled: false, bypass: [ada]'), { enabled: true }));
  assert.deepEqual(
    off.changes.map(({ key, risk }) => [key, risk]),
    [
      ['interactions.pull_request_cap.enabled', 'sensitive'],
      ['interactions.pull_request_cap.bypass', 'normal'],
    ],
  );

  const added = await planned(account(config('bypass: [ada, old, eli]')));
  assert.deepEqual(
    added.changes.map(({ risk }) => risk),
    ['sensitive'],
  );
});

test('a change that lets more pull requests be open is sensitive, a tighter one is not', async () => {
  const risks = async (declared: string): Promise<string[]> =>
    (await planned(account(config(declared), { enabled: true }))).changes.map(({ risk }) => risk);

  assert.deepEqual(await risks('max_open: 11'), ['sensitive']);
  assert.deepEqual(await risks('max_open: 9'), ['normal']);
  assert.deepEqual(await risks('include_drafts: true'), ['normal']);

  const counting = account(config('include_drafts: false'), { enabled: true });
  counting.edit((state) => {
    const stored = state.owners.acme?.repos.api?.pullRequestCap;
    if (stored) stored.include_drafts = true;
  });
  assert.deepEqual(
    (await planned(counting)).changes.map(({ risk }) => risk),
    ['sensitive'],
  );
});

test('a number written while the cap is off is warned about', async () => {
  const idle = await planned(account(config('max_open: 3')));
  assert.deepEqual(
    idle.changes.map(({ warningCode }) => warningCode),
    ['pull-request-cap.disabled'],
  );

  for (const github of [
    account(config('max_open: 3'), { enabled: true }),
    account(config('enabled: true, max_open: 3')),
  ]) {
    const { changes } = await planned(github);
    assert.ok(changes.every(({ warningCode }) => warningCode === undefined));
  }
});

for (const status of [404, 405]) {
  test(`a cap GitHub answers ${status} for is blocked as unsupported`, async () => {
    const github = account(config('enabled: true, bypass: [ada]', 'enabled: true'));
    github.edit((state) => {
      state.failures = {
        [`GET ${CAP}`]: status,
        [`GET ${BYPASS}`]: status,
        [`GET ${ORGANIZATION_CAP}`]: status,
      };
    });
    const { blocked } = await planned(github);

    assert.deepEqual(
      blocked.map(({ blockedCode }) => blockedCode),
      ['unsupported.setting', 'unsupported.setting', 'unsupported.setting'],
    );
  });
}

test('a read or a write GitHub refuses is told apart from what it does not offer', async () => {
  const unread = account(config('enabled: true'));
  unread.edit((state) => {
    state.failures = { [`GET ${CAP}`]: 403 };
  });
  assert.deepEqual(
    (await planned(unread)).blocked.map(({ blockedCode }) => blockedCode),
    ['read.forbidden'],
  );

  const unwritten = account(config('enabled: true'));
  unwritten.edit((state) => {
    state.failures = { [`PATCH ${CAP}`]: 405 };
  });
  const result = await unwritten.run(['apply', '--yes']);
  assert.equal(result.status, 4, result.stdout + result.stderr);
});

test('a personal account has no organization cap', async () => {
  const { blocked } = await planned(
    account(config('enabled: false', 'enabled: true'), { kind: 'user' }),
  );

  assert.deepEqual(
    blocked.map(({ key, blockedCode }) => [key, blockedCode]),
    [['organization.interactions.pull_request_cap.enabled', 'unsupported.owner-kind']],
  );
});

const many = Array.from({ length: 101 }, (_, index) => `user${index}`).join(', ');

for (const [name, declared, problem] of [
  [
    'a number above the limit',
    'defaults: { interactions: { pull_request_cap: { max_open: 1001 } } }',
    /max_open/u,
  ],
  [
    'a number below one',
    'organization: { interactions: { pull_request_cap: { max_open: 0 } } }',
    /max_open/u,
  ],
  [
    'a login written twice',
    'defaults: { interactions: { pull_request_cap: { bypass: [ada, Ada] } } }',
    /one name to GitHub/u,
  ],
  [
    'too many logins',
    `defaults: { interactions: { pull_request_cap: { bypass: [${many}] } } }`,
    /more than 100/u,
  ],
  [
    'a bypass list of an organization',
    'organization: { interactions: { pull_request_cap: { bypass: [ada] } } }',
    /bypass/u,
  ],
] as const) {
  test(`${name} is refused when it loads`, () => {
    const path = join(mkdtempSync(join(tmpdir(), 'octoform-cap-')), 'octoform.yml');
    writeFileSync(path, `version: 1\nowners:\n  acme:\n    ${declared}\n`, 'utf8');

    assert.throws(() => loadConfig(path), problem);
  });
}
