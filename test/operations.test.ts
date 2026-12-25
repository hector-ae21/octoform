/** Every `ops` action, run end to end against the fake GitHub. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import Ajv from 'ajv';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository, FakeRequest } from './support/fake-github.js';

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/cli-output.schema.json', 'utf8')) as object,
);

/** A string shaped as a GitHub token, made here so that no file holds one. */
const TOKEN = `ghp_${'a1'.repeat(20)}`;

const repository = (over: Partial<FakeRepository> = {}): FakeRepository => ({
  settings: {},
  properties: {},
  rulesets: [],
  workflows: [
    { id: 31, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' },
    { id: 32, name: 'Nightly', path: '.github/workflows/nightly.yml', state: 'disabled_manually' },
  ],
  runs: [
    {
      id: 7,
      name: 'CI',
      run_number: 12,
      head_branch: 'main',
      status: 'in_progress',
      conclusion: null,
    },
    {
      id: 8,
      name: 'CI',
      run_number: 13,
      head_branch: 'main',
      status: 'completed',
      conclusion: 'failure',
    },
    {
      id: 9,
      name: 'CI',
      run_number: 14,
      head_branch: 'main',
      status: 'completed',
      conclusion: 'success',
    },
  ],
  ...over,
});

const organization = (over: Partial<FakeOwner> = {}): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: { api: repository(), legacy: repository(), frozen: repository() },
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
  admins: ['admin'],
  members: ['luis'],
  invitations: [
    { id: 41, login: 'eva', role: 'direct_member', created_at: '2026-08-01T00:00:00Z' },
  ],
  ...over,
});

const config = `version: 1
owners:
  acme:
    exclude: { repos: [legacy] }
    repos:
      frozen: { manage: false }
`;

const one = (text = config, owner: FakeOwner = organization()): Fixture =>
  fixture(text, { acme: owner });

interface Action {
  command: string[];
  /** The command without one option it needs. */
  incomplete: string[];
  /** An option of another action. */
  superfluous: string[];
  write: FakeRequest;
  outcome: string;
  /** A command whose target is already as asked. */
  settled?: string[];
  /** A command that names nothing there is. */
  absent: string[];
  repository: boolean;
}

const workflow = (action: string, file: string): string[] => [
  'ops',
  'workflow',
  action,
  '--repo',
  'api',
  '--workflow',
  file,
];
const run = (action: string, id: string, ...more: string[]): string[] => [
  'ops',
  'run',
  action,
  '--repo',
  'api',
  '--run',
  id,
  ...more,
];
const base = '/repos/acme/api/actions';

const ACTIONS: Action[] = [
  {
    command: workflow('dispatch', 'ci.yml'),
    incomplete: ['ops', 'workflow', 'dispatch', '--repo', 'api'],
    superfluous: ['--failed'],
    write: { method: 'POST', path: `${base}/workflows/31/dispatches`, body: { ref: 'main' } },
    outcome: 'dispatched',
    absent: workflow('dispatch', 'none.yml'),
    repository: true,
  },
  {
    command: workflow('enable', 'nightly.yml'),
    incomplete: ['ops', 'workflow', 'enable', '--workflow', 'ci.yml'],
    superfluous: ['--ref', 'main'],
    write: { method: 'PUT', path: `${base}/workflows/32/enable` },
    outcome: 'enabled',
    settled: workflow('enable', 'ci.yml'),
    absent: workflow('enable', 'none.yml'),
    repository: true,
  },
  {
    command: workflow('disable', '31'),
    incomplete: ['ops', 'workflow', 'disable', '--repo', 'api'],
    superfluous: ['--input', 'a=b'],
    write: { method: 'PUT', path: `${base}/workflows/31/disable` },
    outcome: 'disabled',
    settled: workflow('disable', 'nightly.yml'),
    absent: workflow('disable', '99'),
    repository: true,
  },
  {
    command: run('cancel', '7'),
    incomplete: ['ops', 'run', 'cancel', '--repo', 'api'],
    superfluous: ['--failed'],
    write: { method: 'POST', path: `${base}/runs/7/cancel` },
    outcome: 'canceled',
    settled: run('cancel', '9'),
    absent: run('cancel', '99'),
    repository: true,
  },
  {
    command: run('rerun', '8'),
    incomplete: ['ops', 'run', 'rerun', '--run', '8'],
    superfluous: ['--workflow', 'ci.yml'],
    write: { method: 'POST', path: `${base}/runs/8/rerun` },
    outcome: 'restarted',
    absent: run('rerun', '99'),
    repository: true,
  },
  {
    command: run('rerun', '8', '--failed'),
    incomplete: ['ops', 'run', 'rerun', '--repo', 'api', '--failed'],
    superfluous: ['--ref', 'main'],
    write: { method: 'POST', path: `${base}/runs/8/rerun-failed-jobs` },
    outcome: 'restarted',
    settled: run('rerun', '9', '--failed'),
    absent: run('rerun', '99', '--failed'),
    repository: true,
  },
  {
    command: ['ops', 'members', 'withdraw', '--user', 'Eva'],
    incomplete: ['ops', 'members', 'withdraw'],
    superfluous: ['--role', 'admin'],
    write: { method: 'DELETE', path: '/orgs/acme/invitations/41' },
    outcome: 'withdrawn',
    settled: ['ops', 'members', 'withdraw', '--user', 'luis'],
    absent: ['ops', 'members', 'withdraw', '--user', 'nobody'],
    repository: false,
  },
];

interface Entry {
  exitCode: number;
  result?: { outcome: string };
  error?: { code: string; message: string };
}

/** The document of a run, checked against the published schema. */
function document(found: CliRun): {
  command: string;
  error?: { code: string };
  owners?: Entry[];
} {
  const parsed = JSON.parse(found.stdout) as ReturnType<typeof document>;
  assert.ok(validate(parsed), JSON.stringify(validate.errors, null, 2) + found.stdout);
  return parsed;
}

const entry = (found: CliRun): Entry => {
  const [first] = document(found).owners ?? [];
  assert.ok(first, found.stdout + found.stderr);
  return first;
};

const json = ['--format', 'json'];
const title = (command: string[]): string => command.join(' ');

describe('operations', { concurrency: true }, () => {
  for (const action of ACTIONS) {
    const { command, write } = action;

    test(`${title(command)} asks before its write, and sends exactly that one`, async () => {
      const found = await one().run(command, undefined, {
        answerWhenAsked: { question: 'Do it?', reply: 'y\n' },
      });

      assert.equal(found.status, 0, found.stdout + found.stderr);
      assert.deepEqual(
        found.sentBeforeAnswer?.filter((request) => request.method !== 'GET'),
        [],
      );
      assert.deepEqual(found.writes, [write]);
    });

    test(`${title(command)} declined writes nothing and exits 1`, async () => {
      const found = await one().run([...command, ...json], 'n\n');

      assert.equal(found.status, 1, found.stdout + found.stderr);
      assert.equal(entry(found).result?.outcome, 'declined');
      assert.equal(entry(found).error?.code, 'run.declined');
      assert.deepEqual(found.writes, []);
    });

    test(`${title(command)} --yes reports what it did as JSON`, async () => {
      const found = await one().run([...command, '--yes', ...json]);

      assert.equal(found.status, 0, found.stdout + found.stderr);
      assert.equal(document(found).command, command.slice(0, 3).join(' '));
      assert.equal(entry(found).result?.outcome, action.outcome);
      assert.deepEqual(found.writes, [write]);
    });

    test(`${title(command)} sends the write once when the server fails, and says so`, async () => {
      const target = one();
      target.edit((state) => {
        state.failures = { [`${write.method} ${write.path}`]: 502 };
      });
      const found = await target.run([...command, '--yes', ...json]);

      assert.equal(found.status, 5, found.stdout + found.stderr);
      assert.equal(entry(found).error?.code, 'github.unavailable');
      assert.match(
        entry(found).error?.message ?? '',
        /may have taken effect and was not sent again/u,
      );
      assert.deepEqual(found.writes, [write]);
    });

    test(`${title(action.absent)}: nothing to act on`, async () => {
      const found = await one().run([...action.absent, '--yes', ...json]);

      if (action.repository) {
        assert.equal(found.status, 4, found.stdout + found.stderr);
        assert.equal(entry(found).error?.code, 'github.not-found');
      } else {
        assert.equal(found.status, 0, found.stdout + found.stderr);
        assert.equal(entry(found).result?.outcome, 'unchanged');
      }
      assert.deepEqual(found.writes, []);
    });

    const { settled } = action;
    if (settled) {
      test(`${title(settled)}: already so, succeeds without writing`, async () => {
        const found = await one().run([...settled, '--yes', ...json]);

        assert.equal(found.status, 0, found.stdout + found.stderr);
        assert.equal(entry(found).result?.outcome, 'unchanged');
        assert.match(found.stderr, /Nothing was sent\./u);
        assert.deepEqual(found.writes, []);
      });
    }

    for (const [why, args] of [
      ['a needed option is missing', action.incomplete],
      ['an option of another action is given', [...command, ...action.superfluous]],
    ] as const) {
      test(`${title([...args])}: ${why}, so nothing is read`, async () => {
        const found = await one().run([...args, '--yes']);

        assert.equal(found.status, 2, found.stdout + found.stderr);
        assert.deepEqual(found.requests, []);
      });
    }

    test(`${title(command)} needs --owner when the configuration has several`, async () => {
      const target = fixture('version: 1\nowners:\n  acme:\n  globex:\n', {
        acme: organization(),
        globex: organization({ id: 12 }),
      });
      const found = await target.run([...command, '--yes', ...json]);

      assert.equal(found.status, 2, found.stdout + found.stderr);
      assert.equal(document(found).error?.code, 'usage.missing-value');
      assert.deepEqual(found.requests, []);

      const named = await target.run([...command, '--owner', 'acme', '--yes']);
      assert.equal(named.status, 0, named.stdout + named.stderr);
      assert.deepEqual(named.writes, [write]);
    });

    if (!action.repository) continue;
    for (const [name, why] of [
      ['legacy', /is excluded by the configuration/u],
      ['frozen', /has manage: false/u],
    ] as const) {
      test(`${title(command)} refuses the repository ${name}`, async () => {
        const args = command.map((arg) => (arg === 'api' ? name : arg));
        const found = await one().run([...args, '--yes', ...json]);

        assert.equal(found.status, 4, found.stdout + found.stderr);
        assert.equal(entry(found).error?.code, 'run.repository-excluded');
        assert.match(entry(found).error?.message ?? '', why);
        assert.deepEqual(found.writes, []);
      });
    }
  }
});

test('dispatch sends the ref and the inputs it was given', async () => {
  const found = await one().run([
    ...workflow('dispatch', 'ci.yml'),
    '--ref',
    'v1.0.0',
    '--input',
    'target=staging',
    '--input',
    'flags=a=b',
    '--yes',
  ]);

  assert.equal(found.status, 0, found.stdout + found.stderr);
  assert.match(found.stdout, /Inputs: target=staging, flags=a=b/u);
  assert.match(found.stdout, /Dispatched as run \d+: https:\/\/github\.com\/acme\/api\/actions/u);
  assert.deepEqual(found.writes, [
    {
      method: 'POST',
      path: `${base}/workflows/31/dispatches`,
      body: { ref: 'v1.0.0', inputs: { target: 'staging', flags: 'a=b' } },
    },
  ]);
});

test('dispatch refuses an input that looks like a credential, without printing it', async () => {
  const found = await one().run([
    ...workflow('dispatch', 'ci.yml'),
    '--input',
    `key=${TOKEN}`,
    '--yes',
    ...json,
  ]);

  assert.equal(found.status, 2, found.stdout + found.stderr);
  assert.equal(entry(found).error?.code, 'usage.invalid-value');
  assert.doesNotMatch(found.stdout + found.stderr, new RegExp(TOKEN));
  assert.deepEqual(found.writes, []);
});

for (const args of [
  ['--input', 'target'],
  ['--input', 'a=1', '--input', 'a=2'],
]) {
  test(`dispatch ${args.join(' ')} is a usage error`, async () => {
    const found = await one().run([...workflow('dispatch', 'ci.yml'), ...args, '--yes']);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.deepEqual(found.requests, []);
  });
}

for (const [args, why] of [
  [workflow('dispatch', 'nightly.yml'), /is disabled_manually, so it cannot be dispatched/u],
  [run('rerun', '7'), /has not finished/u],
] as const) {
  test(`${args.join(' ')} is refused in that state`, async () => {
    const found = await one().run([...args, '--yes', ...json]);

    assert.equal(found.status, 4, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'run.state-conflict');
    assert.match(entry(found).error?.message ?? '', why);
    assert.deepEqual(found.writes, []);
  });
}

test('the recorded type of a repository can say it is not managed', async () => {
  const text = `version: 1
owners:
  acme:
    classify: { property: kind, rules: [] }
    types: { archive: { manage: false } }
`;
  const api = repository({ properties: { kind: 'archive' } });
  const found = await one(text, organization({ repos: { api } })).run([
    ...run('cancel', '7'),
    '--yes',
  ]);

  assert.equal(found.status, 4, found.stdout + found.stderr);
  assert.match(found.stderr, /has manage: false/u);
  assert.deepEqual(found.writes, []);
});

test('ops members is members under another name', async () => {
  for (const [action, person, path] of [
    ['invite', 'nuria', '/orgs/acme/invitations'],
    ['remove', 'luis', '/orgs/acme/memberships/luis'],
    ['convert', 'luis', '/orgs/acme/outside_collaborators/luis'],
  ] as const) {
    const args = [action, '--user', person, '--yes'];
    const found = await one().run(['ops', 'members', ...args]);
    const plain = await one().run(['members', ...args]);

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.deepEqual(found.writes, plain.writes);
    assert.equal(found.writes[0]?.path, path);
    assert.equal(found.stdout, plain.stdout);
  }
});

for (const [args, command] of [
  [['ops'], 'ops'],
  [['ops', 'wibble'], 'ops wibble'],
  [['ops', 'workflow'], 'ops workflow'],
  [['ops', 'run', 'wibble'], 'ops run wibble'],
  [['ops', 'members', 'wibble'], 'ops members wibble'],
  [['ops', 'run', 'cancel', 'wibble'], 'ops run cancel'],
  [['members', 'withdraw', '--user', 'eva'], 'members withdraw'],
] as const) {
  test(`${args.join(' ')}: names no command`, async () => {
    const found = await one().run([...args, ...json]);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.equal(document(found).command, command);
    assert.equal(document(found).error?.code, 'usage.unknown-command');
    assert.deepEqual(found.requests, []);
  });
}
