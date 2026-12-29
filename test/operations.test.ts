/** Every `ops` action, run end to end against the fake GitHub. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Ajv } from 'ajv';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type {
  FakeDelivery,
  FakeInstallation,
  FakeInteractionLimit,
  FakeOwner,
  FakeRepository,
  FakeRequest,
  FakeRunner,
} from './support/fake-github.js';

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/cli-output.schema.json', 'utf8')) as object,
);

/** A string shaped as a GitHub token, made here so that no file holds one. */
const TOKEN = `ghp_${'a1'.repeat(20)}`;

/** An address whose query is a secret of the receiver. */
const HOOK = 'https://hook.example.com/in?key=s3cr3t';
const SHOWN = 'https://hook.example.com/in';
/** Beyond what a number holds exactly. */
const BIG = '3000000000000000001';

const runner = (id: number, name: string, over: Partial<FakeRunner> = {}): FakeRunner => ({
  id,
  name,
  os: 'linux',
  status: 'online',
  busy: false,
  labels: [{ name: 'self-hosted' }, { name: 'gpu' }],
  runner_group_id: 1,
  version: '2.320.0',
  ...over,
});

const delivery = (id: number | string, over: Partial<FakeDelivery> = {}): FakeDelivery => ({
  id,
  event: 'issues',
  action: 'opened',
  status: 'Invalid HTTP Response: 500',
  status_code: 500,
  delivered_at: '2026-12-01T10:00:00Z',
  redelivery: false,
  request: { headers: { 'X-Secret': 'header-marker' }, payload: { note: 'payload-marker' } },
  response: { headers: { 'X-Reply': 'header-marker' }, payload: 'payload-marker' },
  ...over,
});

const interactionLimit = (origin: string): FakeInteractionLimit => ({
  limit: 'contributors_only',
  origin,
  expires_at: '2026-12-31T00:00:00Z',
});

const runners = (): FakeRunner[] => [
  runner(51, 'build-1'),
  runner(52, 'build-2', { busy: true }),
  runner(53, 'twin'),
  runner(54, 'twin'),
];

const hooks = (): NonNullable<FakeRepository['hooks']> => [
  {
    id: 61,
    active: true,
    events: ['issues'],
    updated_at: '2026-08-01T00:00:00Z',
    config: { url: HOOK },
    deliveries: [
      delivery(101, { delivered_at: '2026-11-01T10:00:00Z' }),
      delivery(BIG, { action: null, event: 'push', status: 'OK', status_code: 200 }),
    ],
  },
];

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
  runners: runners(),
  hooks: hooks(),
  interactionLimit: interactionLimit('repository'),
  ...over,
});

const organization = (over: Partial<FakeOwner> = {}): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: { api: repository(), legacy: repository(), frozen: repository() },
  properties: {},
  rulesets: [],
  runners: runners(),
  hooks: hooks(),
  interactionLimit: interactionLimit('organization'),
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
const limiting = (repo: string, to = 'collaborators_only'): string[] => [
  'ops',
  'interactions',
  'limit',
  '--repo',
  repo,
  '--to',
  to,
  '--for',
  'one_week',
];
const clearing = (repo: string): string[] => ['ops', 'interactions', 'clear', '--repo', repo];
const removal = (name: string, ...more: string[]): string[] => [
  'ops',
  'runners',
  'remove',
  '--repo',
  'api',
  '--runner',
  name,
  ...more,
];
const redelivery = (id: string, url = HOOK): string[] => [
  'ops',
  'webhooks',
  'redeliver',
  '--repo',
  'api',
  '--url',
  url,
  '--delivery',
  id,
];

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
    command: removal('build-1', '--allow-destructive'),
    incomplete: ['ops', 'runners', 'remove', '--repo', 'api'],
    superfluous: ['--failed'],
    write: { method: 'DELETE', path: `${base}/runners/51` },
    outcome: 'removed',
    absent: removal('none', '--allow-destructive'),
    repository: true,
  },
  {
    command: redelivery('101'),
    incomplete: ['ops', 'webhooks', 'redeliver', '--repo', 'api', '--url', HOOK],
    superfluous: ['--allow-destructive'],
    write: { method: 'POST', path: '/repos/acme/api/hooks/61/deliveries/101/attempts' },
    outcome: 'redelivered',
    absent: redelivery('999'),
    repository: true,
  },
  {
    command: limiting('api'),
    incomplete: ['ops', 'interactions', 'limit', '--repo', 'api', '--to', 'existing_users'],
    superfluous: ['--failed'],
    write: {
      method: 'PUT',
      path: '/repos/acme/api/interaction-limits',
      body: { limit: 'collaborators_only', expiry: 'one_week' },
    },
    outcome: 'limited',
    absent: limiting('nothing'),
    repository: true,
  },
  {
    command: clearing('api'),
    incomplete: ['ops', 'interactions'],
    superfluous: ['--for', 'one_day'],
    write: { method: 'DELETE', path: '/repos/acme/api/interaction-limits' },
    outcome: 'cleared',
    absent: clearing('nothing'),
    repository: true,
  },
  {
    command: ['ops', 'members', 'withdraw', '--user', 'Eva'],
    incomplete: ['ops', 'members', 'withdraw'],
    superfluous: ['--role', 'admin'],
    write: { method: 'DELETE', path: '/orgs/acme/invitations/41' },
    outcome: 'withdrawn',
    absent: ['ops', 'members', 'withdraw', '--user', 'nobody'],
    repository: false,
  },
];

interface Entry {
  exitCode: number;
  result?: { outcome: string; [name: string]: unknown };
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

      assert.equal(found.status, 4, found.stdout + found.stderr);
      assert.equal(entry(found).error?.code, 'github.not-found');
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
    const args = [
      action,
      '--user',
      person,
      '--yes',
      ...(action === 'invite' ? [] : ['--allow-destructive']),
    ];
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

for (const where of [[], ['--repo', 'api']]) {
  const place = where.length === 0 ? 'acme' : 'acme/api';
  const path = where.length === 0 ? '/orgs/acme' : '/repos/acme/api';

  test(`ops runners list of ${place} prints a table and writes nothing`, async () => {
    const found = await one().run(['ops', 'runners', 'list', ...where]);

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.match(found.stdout, new RegExp(`Runners of ${place}:`, 'u'));
    assert.match(found.stdout, /NAME +OS +STATUS +BUSY +GROUP +VERSION +LABELS/u);
    assert.match(found.stdout, /build-2 +linux +online +yes +1 +2\.320\.0 +self-hosted, gpu/u);
    assert.doesNotMatch(found.stdout + found.stderr, /Do it\?/u);
    assert.ok(found.requests.some((request) => request.path === `${path}/actions/runners`));
    assert.deepEqual(found.writes, []);
  });

  test(`ops runners list of ${place} reports the runners as JSON`, async () => {
    const found = await one().run(['ops', 'runners', 'list', ...where, ...json]);
    const result = entry(found).result as unknown as { runners: unknown[]; outcome: string };

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.equal(result.outcome, 'listed');
    assert.deepEqual(result.runners[0], {
      name: 'build-1',
      os: 'linux',
      labels: ['self-hosted', 'gpu'],
      status: 'online',
      busy: false,
      groupId: 1,
      version: '2.320.0',
    });
  });

  test(`ops webhooks deliveries of ${place} lists them newest first`, async () => {
    const args = ['ops', 'webhooks', 'deliveries', '--url', HOOK, ...where];
    const found = await one().run([...args, ...json]);
    const result = entry(found).result as unknown as { url: string; deliveries: unknown[] };

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.equal(result.url, SHOWN);
    assert.deepEqual(result.deliveries, [
      {
        id: BIG,
        event: 'push',
        status: 'OK',
        code: 200,
        deliveredAt: '2026-12-01T10:00:00Z',
        redelivery: false,
      },
      {
        id: '101',
        event: 'issues',
        action: 'opened',
        status: 'Invalid HTTP Response: 500',
        code: 500,
        deliveredAt: '2026-11-01T10:00:00Z',
        redelivery: false,
      },
    ]);
    assert.doesNotMatch(found.stdout + found.stderr, /s3cr3t|marker/u);
    assert.deepEqual(
      found.requests.filter((request) => request.path.includes('/deliveries')),
      [{ method: 'GET', path: `${path}/hooks/61/deliveries`, query: '?per_page=30' }],
    );
    assert.deepEqual(found.writes, []);

    const text = await one().run(args);
    assert.match(text.stdout, new RegExp(`${BIG} +push +- +OK +200`, 'u'));
    assert.doesNotMatch(text.stdout + text.stderr, /s3cr3t|marker/u);
  });

  test(`ops webhooks redeliver of ${place} sends an id beyond a safe integer whole`, async () => {
    const found = await one().run(
      ['ops', 'webhooks', 'redeliver', '--url', HOOK, '--delivery', BIG, ...where],
      'y\n',
    );

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.match(found.stdout, /push, delivered 2026-12-01T10:00:00Z, which ended as OK \(200\)/u);
    assert.doesNotMatch(found.stdout + found.stderr, /s3cr3t|marker/u);
    assert.deepEqual(found.writes, [
      { method: 'POST', path: `${path}/hooks/61/deliveries/${BIG}/attempts` },
    ]);
  });
}

test('a delivery older than the listed page is read on its own, without its content', async () => {
  const api = repository();
  const [hook] = api.hooks ?? [];
  assert.ok(hook);
  hook.deliveries = [
    ...Array.from({ length: 30 }, (_, at) => delivery(200 + at)),
    delivery(999, { event: 'ping' }),
  ];
  const found = await one(config, organization({ repos: { api } })).run([
    ...redelivery('999'),
    '--yes',
    ...json,
  ]);

  assert.equal(found.status, 0, found.stdout + found.stderr);
  assert.match(found.stderr, /ping\.opened/u);
  assert.doesNotMatch(found.stdout + found.stderr, /s3cr3t|marker/u);
  assert.equal(found.writes.length, 1);
});

for (const args of [
  ['ops', 'webhooks', 'deliveries', '--repo', 'api'],
  redelivery('101').slice(0, -2),
]) {
  test(`${args.slice(0, 3).join(' ')} with an address no webhook has`, async () => {
    const more = args[2] === 'redeliver' ? ['--delivery', '101'] : [];
    const at = args.indexOf('--url');
    const other = at < 0 ? [...args] : args.slice(0, at);
    const found = await one().run([
      ...other,
      '--url',
      'https://hook.example.com/in?key=other',
      ...more,
      ...json,
    ]);

    assert.equal(found.status, 4, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'github.not-found');
    assert.doesNotMatch(found.stdout + found.stderr, /key=/u);
    assert.deepEqual(found.writes, []);
  });
}

test('two webhooks with one address are not guessed between', async () => {
  const api = repository();
  api.hooks = [...hooks(), ...hooks().map((hook) => ({ ...hook, id: 62 }))];
  const found = await one(config, organization({ repos: { api } })).run([
    ...redelivery('101'),
    '--yes',
    ...json,
  ]);

  assert.equal(found.status, 4, found.stdout + found.stderr);
  assert.equal(entry(found).error?.code, 'run.state-conflict');
  assert.deepEqual(found.writes, []);
});

for (const [name, why] of [
  ['build-2', /is running a job/u],
  ['twin', /several runners named/u],
] as const) {
  test(`ops runners remove refuses ${name}`, async () => {
    const found = await one().run([...removal(name), '--allow-destructive', '--yes', ...json]);

    assert.equal(found.status, 4, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'run.state-conflict');
    assert.match(entry(found).error?.message ?? '', why);
    assert.deepEqual(found.writes, []);
  });
}

test('ops runners remove with --yes alone is not authorized', async () => {
  const found = await one().run([...removal('build-1'), '--yes', ...json]);

  assert.equal(found.status, 4, found.stdout + found.stderr);
  assert.equal(entry(found).error?.code, 'run.needs-permission');
  assert.equal(entry(found).result?.outcome, 'refused');
  assert.match(entry(found).error?.message ?? '', /Add --allow-destructive/u);
  assert.deepEqual(found.writes, []);
});

for (const [reply, status] of [
  ['acme\n', 0],
  ['y\n', 1],
] as const) {
  test(`ops runners remove without flags takes the owner login, not ${reply.trim()}`, async () => {
    const found = await one().run(['ops', 'runners', 'remove', '--runner', 'build-1'], undefined, {
      answerWhenAsked: {
        question: 'It has to be registered again to come back. Type acme to confirm:',
        reply,
      },
    });

    assert.equal(found.status, status, found.stdout + found.stderr);
    assert.deepEqual(
      found.writes,
      status === 0 ? [{ method: 'DELETE', path: '/orgs/acme/actions/runners/51' }] : [],
    );
  });
}

test('ops runners remove with --allow-destructive says it too, asking y/N', async () => {
  const found = await one().run(removal('build-1', '--allow-destructive'), 'y\n');

  assert.equal(found.status, 0, found.stdout + found.stderr);
  assert.match(found.stdout, /registered again to come back\. Do it\? \[y\/N\]/u);
});

for (const args of [
  ['ops', 'runners', 'list'],
  ['ops', 'runners', 'remove', '--runner', 'build-1', '--allow-destructive'],
  ['ops', 'webhooks', 'deliveries', '--url', HOOK],
  ['ops', 'webhooks', 'redeliver', '--url', HOOK, '--delivery', '101'],
]) {
  const name = args.slice(0, 3).join(' ');
  const yes = args.includes('--runner') || args.includes('--delivery') ? ['--yes'] : [];

  test(`${name} of a personal account needs --repo`, async () => {
    const found = await one(config, organization({ kind: 'user' })).run([...args, ...yes, ...json]);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'config.not-applicable');
    assert.deepEqual(found.writes, []);
  });

  for (const excluded of ['legacy', 'frozen']) {
    test(`${name} refuses the repository ${excluded}`, async () => {
      const found = await one().run([...args, '--repo', excluded, ...yes, ...json]);

      assert.equal(found.status, 4, found.stdout + found.stderr);
      assert.equal(entry(found).error?.code, 'run.repository-excluded');
      assert.deepEqual(found.writes, []);
    });
  }
}

for (const args of [
  ['ops', 'runners'],
  ['ops', 'runners', 'list', '--runner', 'build-1'],
  ['ops', 'runners', 'list', '--yes'],
  ['ops', 'webhooks', 'deliveries'],
  ['ops', 'webhooks', 'deliveries', '--url', HOOK, '--delivery', '101'],
  ['ops', 'webhooks', 'redeliver', '--delivery', '101'],
  ['ops', 'webhooks', 'redeliver', '--url', HOOK, '--delivery', 'abc'],
]) {
  test(`${args.join(' ')} is a usage error`, async () => {
    const found = await one().run(args);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.doesNotMatch(found.stdout + found.stderr, /s3cr3t/u);
    assert.deepEqual(found.requests, []);
  });
}

test('ops members withdraw finds neither a member nor an invitation to an address', async () => {
  const owner = organization({
    invitations: [{ id: 43, email: 'new@example.com', role: 'direct_member' }],
  });
  for (const user of ['luis', 'new@example.com']) {
    const found = await one(config, owner).run([
      'ops',
      'members',
      'withdraw',
      '--user',
      user,
      '--yes',
      ...json,
    ]);

    assert.equal(found.status, 4, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'github.not-found');
    assert.match(entry(found).error?.message ?? '', /is withdrawn on GitHub/u);
    assert.deepEqual(found.writes, []);
  }
});

for (const where of [[], ['--repo', 'api']]) {
  const place = where.length === 0 ? 'acme' : 'acme/api';
  const path = where.length === 0 ? '/orgs/acme' : '/repos/acme/api';
  const origin = where.length === 0 ? 'organization' : 'repository';
  const show = ['ops', 'interactions', 'show', ...where];

  test(`ops interactions show of ${place} reports the limit and writes nothing`, async () => {
    const found = await one().run([...show, ...json]);

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.deepEqual(entry(found).result?.inForce, {
      limit: 'contributors_only',
      origin,
      expiresAt: '2026-12-31T00:00:00Z',
    });
    assert.match(found.stderr, new RegExp(`on ${place} are limited to contributors_only`, 'u'));
    assert.deepEqual(found.writes, []);
  });

  test(`ops interactions of ${place} without a limit: none shown, nothing to clear`, async () => {
    const api = repository();
    delete api.interactionLimit;
    const owner = organization({ repos: { api } });
    delete owner.interactionLimit;
    const shown = await one(config, owner).run([...show, ...json]);
    const cleared = await one(config, owner).run([
      'ops',
      'interactions',
      'clear',
      ...where,
      ...json,
    ]);

    assert.equal(entry(shown).result?.inForce, null);
    assert.equal(cleared.status, 0, cleared.stdout + cleared.stderr);
    assert.equal(entry(cleared).result?.outcome, 'unchanged');
    assert.match(cleared.stderr, /Nothing to clear\./u);
    assert.deepEqual(cleared.writes, []);
  });

  test(`ops interactions limit of ${place} sends an identical limit again`, async () => {
    const found = await one().run(
      ['ops', 'interactions', 'limit', '--to', 'contributors_only', '--for', 'one_day', ...where],
      'y\n',
    );

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.match(found.stdout, /In force now: contributors_only until 2026-12-31/u);
    assert.match(found.stdout, /sending it starts its time again/u);
    assert.equal(/replaces the limits of its repositories/u.test(found.stdout), !where.length);
    assert.match(found.stdout, /Limited until 2027-01-01/u);
    assert.deepEqual(found.writes, [
      {
        method: 'PUT',
        path: `${path}/interaction-limits`,
        body: { limit: 'contributors_only', expiry: 'one_day' },
      },
    ]);
  });

  test(`ops interactions clear of ${place} removes its limit`, async () => {
    const found = await one().run(['ops', 'interactions', 'clear', ...where, '--yes']);

    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.deepEqual(found.writes, [{ method: 'DELETE', path: `${path}/interaction-limits` }]);
  });
}

for (const origin of ['organization', 'user']) {
  for (const command of [limiting('api'), clearing('api')]) {
    test(`ops interactions ${command[2]} refuses a limit set on the ${origin}`, async () => {
      const api = repository({ interactionLimit: interactionLimit(origin) });
      const found = await one(config, organization({ repos: { api } })).run([
        ...command,
        '--yes',
        ...json,
      ]);

      assert.equal(found.status, 4, found.stdout + found.stderr);
      assert.equal(entry(found).error?.code, 'run.state-conflict');
      assert.match(entry(found).error?.message ?? '', /is set on the (organization|account) acme/u);
      assert.deepEqual(found.writes, []);
    });
  }
}

test('ops interactions limit refuses a private repository before asking', async () => {
  const api = repository({ settings: { visibility: 'private', private: true } });
  const found = await one(config, organization({ repos: { api } })).run([
    ...limiting('api'),
    ...json,
  ]);

  assert.equal(found.status, 4, found.stdout + found.stderr);
  assert.equal(entry(found).error?.code, 'run.state-conflict');
  assert.match(entry(found).error?.message ?? '', /public repositories only/u);
  assert.doesNotMatch(found.stderr, /Do it\?/u);
  assert.deepEqual(found.writes, []);
});

for (const [command, write] of [
  [limiting('api'), 'PUT /repos/acme/api/interaction-limits'],
  [clearing('api'), 'DELETE /repos/acme/api/interaction-limits'],
  [['ops', 'members', 'withdraw', '--user', 'eva'], 'DELETE /orgs/acme/invitations/41'],
] as const) {
  test(`${command.slice(0, 3).join(' ')}: a write without an answer is sent once`, async () => {
    const target = one();
    target.edit((state) => {
      state.failures = { [write]: 0 };
    });
    const found = await target.run([...command, '--yes', ...json]);

    assert.equal(found.status, 5, found.stdout + found.stderr);
    assert.match(entry(found).error?.message ?? '', /was not sent again/u);
    assert.equal(found.writes.length, 1);
  });
}

for (const args of [
  ['ops', 'interactions', 'show'],
  ['ops', 'interactions', 'limit', '--to', 'existing_users', '--for', 'one_day', '--yes'],
  ['ops', 'interactions', 'clear', '--yes'],
]) {
  test(`${args.slice(0, 3).join(' ')} of a personal account needs --repo`, async () => {
    const found = await one(config, organization({ kind: 'user' })).run([...args, ...json]);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.equal(entry(found).error?.code, 'config.not-applicable');
    assert.deepEqual(found.writes, []);
    assert.ok(found.requests.every((request) => !request.path.includes('interaction-limits')));
  });
}

for (const args of [
  ['ops', 'interactions', 'limit', '--for', 'one_day'],
  ['ops', 'interactions', 'limit', '--to', 'everyone', '--for', 'one_day'],
  ['ops', 'interactions', 'limit', '--to', 'existing_users', '--for', 'one_year'],
  ['ops', 'interactions', 'show', '--to', 'existing_users'],
]) {
  test(`${args.join(' ')} is a usage error`, async () => {
    const found = await one().run(args);

    assert.equal(found.status, 2, found.stdout + found.stderr);
    assert.deepEqual(found.requests, []);
  });
}

const installation = (id: number, over: Partial<FakeInstallation> = {}): FakeInstallation => ({
  id,
  app_slug: `app-${id}`,
  repository_selection: 'all',
  permissions: { issues: 'write', contents: 'read' },
  events: ['push', 'issues'],
  suspended_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-02-01T00:00:00Z',
  access_tokens_url: `https://api.github.com/${TOKEN}`,
  html_url: `https://github.com/${TOKEN}`,
  ...over,
});

test('inspect apps reads every page and reports each installation', async () => {
  const installations = [
    ...Array.from({ length: 100 }, (_, at) => installation(at + 1)),
    installation(101, {
      app_slug: 'evil\u001b[2J',
      repository_selection: 'selected',
      suspended_at: '2026-03-01T00:00:00Z',
    }),
  ];
  const target = one(config, organization({ installations }));
  const found = await target.run(['inspect', 'apps', ...json]);
  const apps = (entry(found).result as unknown as { apps: unknown[] }).apps;

  assert.equal(found.status, 0, found.stdout + found.stderr);
  assert.equal(apps.length, 101);
  assert.deepEqual(apps[0], {
    slug: 'app-1',
    id: 1,
    repositorySelection: 'all',
    permissions: ['contents:read', 'issues:write'],
    events: ['issues', 'push'],
    suspended: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-02-01T00:00:00Z',
  });
  assert.doesNotMatch(found.stdout + found.stderr, new RegExp(TOKEN));
  assert.deepEqual(found.writes, []);

  const text = await target.run(['inspect', 'apps']);
  assert.match(text.stdout, /evil\\x1b\[2J \(installation 101\), suspended since 2026-03-01/u);
  assert.match(text.stdout, /permissions: contents:read, issues:write/u);
  assert.ok(!text.stdout.includes('\u001b'));
});

for (const status of [403, 404]) {
  test(`inspect apps answered ${status} names what the listing takes`, async () => {
    const target = one();
    target.edit((state) => {
      state.failures = { 'GET /orgs/acme/installations': status };
    });
    const found = await target.run(['inspect', 'apps', ...json]);

    assert.equal(found.status, status === 403 ? 3 : 5, found.stdout + found.stderr);
    assert.match(
      entry(found).error?.message ?? '',
      /admin:org .* organization_administration: read/u,
    );
  });
}

test('inspect apps needs the admin:org scope on a classic token', async () => {
  const target = one();
  target.edit((state) => {
    state.scopes = 'repo, read:org';
  });
  const found = await target.run(['inspect', 'apps', ...json]);

  assert.equal(found.status, 3, found.stdout + found.stderr);
  assert.equal(document(found).error?.code, 'auth.scope');
});

test('inspect apps of a personal account is refused', async () => {
  const found = await one(config, organization({ kind: 'user' })).run(['inspect', 'apps', ...json]);

  assert.equal(found.status, 2, found.stdout + found.stderr);
  assert.equal(entry(found).error?.code, 'config.not-applicable');
});
