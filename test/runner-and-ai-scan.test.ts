/** Declaring, planning, applying and adopting the Dependabot runner and the AI scans. */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { EXIT_FAILED } from '../src/cli-exit-codes.js';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository, FakeState } from './support/fake-github.js';

const REPO = '/repos/acme/thing';
const RUNNER = `${REPO}/dependabot/runner-settings`;
const SCAN = `${REPO}/code-scanning/ai-scan`;
const ORG_SCAN = '/orgs/acme/code-scanning/ai-scan';

const policy = (security: string): string =>
  `version: 1\nowners:\n  acme:\n    repos:\n      thing: { security: ${security} }\n`;

const organization = (aiScan: string, security = ''): string =>
  `version: 1\nowners:\n  acme:\n    organization: { security: { ai_scan: ${aiScan} } }\n    repos:\n      thing: {${security ? ` security: ${security} ` : ''}}\n`;

const runner = (type: string, label?: string, group: string | null = null) => ({
  runner_type: type,
  runner_labels: label ? [label] : [],
  runner_group: group,
});

const visibility = (value: string): Partial<FakeRepository> => ({
  settings: { visibility: value },
});

function account(
  config: string,
  repo: Partial<FakeRepository> = {},
  owner: Partial<FakeOwner> = {},
): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], ...repo } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      ...owner,
    },
  });
}

const run = (github: Fixture, args: string[]): Promise<CliRun> => github.run(args, '', { env: {} });

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  risk: string;
  blockedCode?: string;
  warningCode?: string;
  outcome?: string;
}

interface Document {
  changes: Listed[];
  blocked: Listed[];
  outcomes: Listed[];
}

function documentOf(result: CliRun): Document {
  const { owners } = JSON.parse(result.stdout) as {
    owners: Array<{ result: Partial<Document> }>;
  };
  const held = owners[0]?.result ?? {};
  return {
    changes: held.changes ?? [],
    blocked: held.blocked ?? [],
    outcomes: held.outcomes ?? [],
  };
}

const planned = async (github: Fixture): Promise<Document> =>
  documentOf(await run(github, ['plan', '--format', 'json']));

const apply = (github: Fixture, ...more: string[]): Promise<CliRun> =>
  run(github, ['apply', '--yes', '--allow-destructive', ...more]);

async function applied(github: Fixture): Promise<CliRun> {
  const result = await apply(github);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function converged(github: Fixture): Promise<void> {
  const { changes, blocked } = await planned(github);
  assert.deepEqual([changes, blocked], [[], []]);
}

const written = (result: CliRun): unknown[] =>
  result.writes.map((request) => [request.method, request.path, request.body]);

const listed = ({ changes }: Document): unknown[] =>
  changes.map(({ key, from, to, risk }) => [key, from, to, risk]);

const codes = ({ blocked }: Document): unknown[] =>
  blocked.map(({ key, blockedCode }) => [key, blockedCode]);

const outcomes = async (github: Fixture): Promise<unknown[]> =>
  documentOf(await apply(github, '--format', 'json')).outcomes.map(
    ({ key, outcome, blockedCode }) => [key, outcome, blockedCode],
  );

function fail(github: Fixture, request: string, status: number, message?: string): void {
  github.edit((state: FakeState) => {
    state.failures[request] = status;
    if (message) state.messages = { [request]: message };
  });
}

const reads = (result: CliRun, path: string): number =>
  result.requests.filter((request) => request.path === path).length;

describe('the Dependabot runner', () => {
  const KEY = 'security.dependabot_runner';
  const labeled = '{ dependabot_runner: { type: labeled, label: deps, group: build } }';

  test('is set with its label and group, and converges', async () => {
    const github = account(policy(labeled), visibility('private'));

    assert.deepEqual(listed(await planned(github)), [
      [KEY, 'standard', 'labeled deps in group build', 'normal'],
    ]);
    const result = await applied(github);

    assert.deepEqual(written(result), [
      ['PUT', RUNNER, { runner_type: 'labeled', runner_labels: ['deps'], runner_group: 'build' }],
    ]);
    await converged(github);
  });

  test('compares the label and the group', async () => {
    for (const [stored, from] of [
      [runner('labeled', 'other', 'build'), 'labeled other in group build'],
      [runner('labeled', 'deps'), 'labeled deps'],
    ] as const) {
      const github = account(policy(labeled), {
        ...visibility('internal'),
        dependabotRunner: stored,
      });
      assert.deepEqual(listed(await planned(github)), [
        [KEY, from, 'labeled deps in group build', 'normal'],
      ]);
    }
  });

  test('drops the group that is not declared, and goes back to standard runners', async () => {
    for (const [declared, body] of [
      ['{ type: labeled, label: deps }', { runner_type: 'labeled', runner_labels: ['deps'] }],
      ['{ type: standard }', { runner_type: 'standard' }],
    ] as const) {
      const github = account(policy(`{ dependabot_runner: ${declared} }`), {
        ...visibility('private'),
        dependabotRunner: runner('labeled', 'deps', 'build'),
      });
      assert.deepEqual(written(await applied(github)), [['PUT', RUNNER, body]]);
      await converged(github);
    }
  });

  test('is no change when both are standard', async () => {
    await converged(account(policy('{ dependabot_runner: { type: standard } }')));
  });

  test('does not apply labeled runners to a public repository', async () => {
    const github = account(policy(labeled), visibility('public'));

    const document = await planned(github);

    assert.deepEqual(document.changes, []);
    assert.deepEqual(codes(document), [[KEY, 'unsupported.visibility']]);
    assert.equal(reads(await run(github, ['plan']), `${REPO}/actions/permissions`), 0);
  });

  test('takes them when the same run makes a public repository private', async () => {
    const github = account(
      `version: 1\nowners:\n  acme:\n    repos:\n      thing: { repo: { visibility: private }, security: ${labeled} }\n`,
      visibility('public'),
    );

    await applied(github);

    await converged(github);
  });

  test('does not apply labeled runners while Actions is disabled', async () => {
    const github = account(policy(labeled), {
      ...visibility('private'),
      actions: { permissions: { enabled: false } },
    });

    const document = await planned(github);

    assert.deepEqual(document.changes, []);
    assert.deepEqual(codes(document), [[KEY, 'unsupported.value']]);
  });

  test('is blocked when it cannot be read', async () => {
    const github = account(policy(labeled), visibility('private'));
    fail(github, `GET ${RUNNER}`, 403);

    assert.deepEqual(codes(await planned(github)), [[KEY, 'read.forbidden']]);
  });

  test('is blocked when GitHub answers with what was stored', async () => {
    const github = account(policy(labeled), {
      ...visibility('private'),
      keptDependabotRunner: true,
    });

    assert.deepEqual(await outcomes(github), [[KEY, 'blocked', 'unsupported.plan']]);
  });
});

describe('the AI scans of a repository', () => {
  const ALL = '{ ai_scan: { pull_requests: true, repository: true, scheduled: true } }';
  const key = (name: string): string => `security.ai_scan.${name}`;

  test('go in one request, with a warning on the scheduled one', async () => {
    const github = account(policy(ALL));

    const document = await planned(github);
    assert.deepEqual(
      document.changes.map((change) => [change.key, change.warningCode]),
      [
        [key('pull_requests'), undefined],
        [key('repository'), undefined],
        [key('scheduled'), 'ai-scan.credits'],
      ],
    );
    assert.match((await run(github, ['plan'])).stdout, /uses AI credits/);

    assert.deepEqual(written(await applied(github)), [
      [
        'PATCH',
        SCAN,
        {
          pr_scan: 'enabled',
          repository_scan: 'enabled',
          scheduled_repository_scan: 'enabled',
        },
      ],
    ]);
    await converged(github);
  });

  test('are each managed alone, and only what differs is sent', async () => {
    const github = account(policy('{ ai_scan: { pull_requests: false, repository: true } }'), {
      aiScan: { pr_scan: 'enabled', repository_scan: 'enabled' },
    });

    assert.deepEqual(listed(await planned(github)), [
      [key('pull_requests'), true, false, 'sensitive'],
    ]);
    assert.deepEqual(written(await applied(github)), [['PATCH', SCAN, { pr_scan: 'disabled' }]]);
  });

  test('are not asked about when none is declared', async () => {
    const github = account(policy('{ ai_scan: { pull_requests: null } }'));

    assert.equal(reads(await run(github, ['plan']), SCAN), 0);
  });

  test('say before applying that a schedule needs the repository scan', async () => {
    const github = account(policy('{ ai_scan: { scheduled: true } }'));

    const result = await run(github, ['plan']);

    assert.match(result.stdout, /declare ai_scan\.repository: true/);
    assert.deepEqual(codes(await planned(github)), [[key('scheduled'), 'declaration.missing']]);
  });

  test('turn the schedule on where the repository scan is already on', async () => {
    const github = account(policy('{ ai_scan: { scheduled: true } }'), {
      aiScan: { repository_scan: 'enabled' },
    });

    assert.deepEqual(written(await applied(github)), [
      ['PATCH', SCAN, { scheduled_repository_scan: 'enabled' }],
    ]);
  });

  test('a feature that is not there blocks what is wanted on, and accepts off', async () => {
    for (const status of [403, 404]) {
      const wanted = account(
        policy('{ ai_scan: { pull_requests: true, repository: false } }'),
        visibility('private'),
      );
      fail(wanted, `GET ${SCAN}`, status);
      assert.deepEqual(codes(await planned(wanted)), [[key('pull_requests'), 'unsupported.plan']]);

      const off = account(
        policy('{ ai_scan: { pull_requests: false, repository: false, scheduled: false } }'),
      );
      fail(off, `GET ${SCAN}`, status);
      await converged(off);
    }
  });

  test('another failed read blocks even what is wanted off', async () => {
    const github = account(policy('{ ai_scan: { pull_requests: false } }'));
    fail(github, `GET ${SCAN}`, 500);

    assert.deepEqual(codes(await planned(github)), [[key('pull_requests'), 'read.failed']]);
  });

  test('tell the refusal of the organization setting with the message', async () => {
    const github = account(policy('{ ai_scan: { pull_requests: true } }'));
    fail(github, `PATCH ${SCAN}`, 422, 'AI Scan is disabled by the organization');

    const result = await apply(github);

    assert.equal(result.status, EXIT_FAILED);
    assert.match(result.stdout, /AI Scan is disabled by the organization/);
  });

  test('block a scan GitHub leaves as it was', async () => {
    const github = account(policy('{ ai_scan: { pull_requests: true } }'), {
      keptAiScans: ['pr_scan'],
    });

    assert.deepEqual(await outcomes(github), [
      [key('pull_requests'), 'blocked', 'unsupported.plan'],
    ]);
  });
});

describe('the AI scans of an organization', () => {
  const key = 'organization.security.ai_scan.pull_requests';

  test('are enabled before those of its repositories', async () => {
    const github = account(
      organization('{ pull_requests: true }', '{ ai_scan: { pull_requests: true } }'),
    );

    const result = await applied(github);

    assert.deepEqual(written(result), [
      ['PATCH', ORG_SCAN, { pr_scan: 'enabled' }],
      ['PATCH', SCAN, { pr_scan: 'enabled' }],
    ]);
    await converged(github);
  });

  test('accept off where the feature is not there, and block on', async () => {
    const off = account(organization('{ pull_requests: false, repository: false }'));
    fail(off, `GET ${ORG_SCAN}`, 404);
    await converged(off);

    const on = account(organization('{ pull_requests: true }'));
    fail(on, `GET ${ORG_SCAN}`, 403);
    assert.deepEqual(codes(await planned(on)), [[key, 'unsupported.plan']]);
  });

  test('are blocked under a personal account', async () => {
    const github = account(organization('{ pull_requests: true }'), {}, { kind: 'user' });

    assert.deepEqual(codes(await planned(github)), [[key, 'unsupported.owner-kind']]);
  });
});

describe('a configuration of the runner and the scans', () => {
  const refusal = (config: string): string => {
    const directory = mkdtempSync(join(tmpdir(), 'octoform-scan-'));
    const path = join(directory, 'octoform.yml');
    writeFileSync(path, config);
    try {
      loadConfig(path);
      return '';
    } catch (error) {
      return String(error);
    }
  };

  test('is refused when it contradicts itself', () => {
    for (const [security, expected] of [
      ['{ dependabot_runner: { type: labeled } }', /needs a "label"/],
      ['{ dependabot_runner: { type: standard, label: a } }', /only with/],
      ['{ dependabot_runner: { type: standard, group: a } }', /only with/],
      ['{ dependabot_runner: { type: labeled, label: " " } }', /needs a "label"/],
      ['{ dependabot_runner: { type: labeled, label: a, group: "" } }', /needs a "group"/],
      ['{ dependabot_runner: { label: a } }', /needs a "type"/],
      ['{ ai_scan: { scheduled: true, repository: false } }', /scheduled/],
      ['{ ai_scan: { weekly: true } }', /weekly/],
    ] as const) {
      assert.match(refusal(policy(security)), expected, security);
    }
    assert.match(refusal(organization('{ scheduled: true }')), /scheduled/);
  });
});

describe('adopting the runner and the scans', () => {
  async function generated(github: Fixture): Promise<string> {
    const directory = mkdtempSync(join(tmpdir(), 'octoform-init-'));
    const path = join(directory, 'generated.yml');
    const result = await run(github, ['init', '--owner', 'acme', '--out', path]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return readFileSync(path, 'utf8');
  }

  test('writes what is not the default', async () => {
    const github = account(
      policy('{}'),
      {
        ...visibility('private'),
        dependabotRunner: runner('labeled', 'deps', 'build'),
        aiScan: { pr_scan: 'enabled' },
      },
      { aiScan: { repository_scan: 'enabled' } },
    );

    const text = await generated(github);

    assert.match(text, /dependabot_runner:\s+type: labeled\s+label: deps\s+group: build/);
    assert.match(text, /ai_scan:\s+pull_requests: true/);
    assert.match(text, /organization:[\s\S]*ai_scan:\s+repository: true/);
  });

  test('writes nothing for the defaults', async () => {
    const text = await generated(account(policy('{}')));

    assert.doesNotMatch(text, /dependabot_runner|ai_scan/);
  });

  test('says when the scans could not be read', async () => {
    const github = account(policy('{}'));
    fail(github, `GET ${SCAN}`, 404);

    assert.match(await generated(github), /security\.ai_scan/);
  });
});
