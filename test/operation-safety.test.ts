/** What an operation refuses, warns about and keeps out of what it prints. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Octokit } from '@octokit/rest';
import { parseArgs } from '../src/cli/arguments.js';
import { findCredentialShapedValue } from '../src/config/credential-scan.js';
import { runInteractionClear, runInteractionShow } from '../src/operations/interactions.js';
import { printable } from '../src/report/format.js';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

const HOSTILE = 'x\u001b[2K\u009b\u202e\u2028y';
const PRINTED = 'x\\x1b[2K\\x9b\\u202e\\u2028y';
const HOOK = 'https://hook.example.com/in';

const repository = (over: Partial<FakeRepository> = {}): FakeRepository => ({
  settings: {},
  properties: {},
  rulesets: [],
  workflows: [{ id: 31, name: HOSTILE, path: '.github/workflows/ci.yml', state: 'active' }],
  runs: [
    {
      id: 7,
      name: 'CI',
      run_number: 12,
      head_branch: HOSTILE,
      status: 'in_progress',
      conclusion: null,
    },
  ],
  runners: [
    {
      id: 51,
      name: HOSTILE,
      os: 'linux',
      status: 'online',
      busy: false,
      labels: [{ name: 'gpu' }],
    },
  ],
  hooks: [
    {
      id: 61,
      active: true,
      events: ['push'],
      updated_at: '2026-08-01T00:00:00Z',
      config: { url: HOOK },
      deliveries: [
        {
          id: 101,
          event: HOSTILE,
          action: null,
          status: 'OK',
          status_code: 200,
          delivered_at: '2026-12-01T10:00:00Z',
          redelivery: false,
          request: { headers: {}, payload: {} },
          response: { headers: {}, payload: '' },
        },
      ],
    },
  ],
  interactionLimit: {
    limit: 'contributors_only',
    origin: 'repository',
    expires_at: '2026-12-31T00:00:00Z',
  },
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
  ...over,
});

const config = `version: 1
owners:
  acme:
    exclude: { repos: [legacy] }
    repos:
      frozen: { manage: false }
`;

const one = (owner: FakeOwner = organization()): Fixture => fixture(config, { acme: owner });

const ops = (area: string, action: string, ...more: string[]): string[] => [
  'ops',
  area,
  action,
  '--repo',
  'api',
  ...more,
];

const writing: Array<[string, string[]]> = [
  ['workflow disable', ops('workflow', 'disable', '--workflow', '31')],
  ['run cancel', ops('run', 'cancel', '--run', '7')],
  ['runners remove', ops('runners', 'remove', '--runner', HOSTILE, '--allow-destructive')],
  ['webhooks redeliver', ops('webhooks', 'redeliver', '--url', HOOK, '--delivery', '101')],
  ['interactions clear', ops('interactions', 'clear')],
];

describe('names from outside', { concurrency: true }, () => {
  for (const [name, command] of [
    ...writing,
    ['runners list', ops('runners', 'list')],
    ['webhooks deliveries', ops('webhooks', 'deliveries', '--url', HOOK)],
  ] as const) {
    test(`${name} prints no control of a name`, async () => {
      const found = await one().run([...command], 'n\n');
      const printed = found.stdout + found.stderr;

      assert.ok(!/[\u001b\u009b\u202e\u2028]/u.test(printed), printed);
      if (name !== 'interactions clear') assert.ok(printed.includes(PRINTED), printed);
    });
  }

  test('the JSON document escapes what JSON leaves as it is, and parses to the same', async () => {
    const found = await one().run([...ops('runners', 'list'), '--format', 'json']);

    assert.ok(!/[\u009b\u2028]/u.test(found.stdout), found.stdout);
    assert.ok(found.stdout.includes('\\u009b') && found.stdout.includes('\\u2028'));
    assert.ok(JSON.stringify(JSON.parse(found.stdout)).includes('\u009b\u202e\u2028'));
  });
});

test('bidirectional controls and invisible characters are escaped, joiners are not', () => {
  for (const code of [
    0x061c, 0x200b, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0xfeff,
  ]) {
    assert.equal(printable(String.fromCharCode(code)), `\\u${code.toString(16).padStart(4, '0')}`);
  }
  assert.equal(printable('a\u200cb\u200dc'), 'a\u200cb\u200dc');
});

describe('a repository that moved', { concurrency: true }, () => {
  const moved = (from: string, to: string): Fixture =>
    one(organization({ redirects: { [from]: to } }));

  for (const [label, to] of [
    ['renamed', 'acme/api-now'],
    ['transferred', 'globex/former'],
  ] as const) {
    test(`a ${label} one is refused, naming where it is now`, async () => {
      const found = await moved('former', to).run([
        'ops',
        'workflow',
        'disable',
        '--repo',
        'former',
        '--workflow',
        '31',
        '--yes',
      ]);

      assert.equal(found.status, 4, found.stdout + found.stderr);
      assert.ok(found.stderr.includes(`"former" of acme is now "${to}"`), found.stderr);
      assert.deepEqual(found.writes, []);
    });
  }

  for (const [former, said] of [
    ['legacy', /is excluded/u],
    ['frozen', /has manage: false/u],
  ] as const) {
    test(`the policy of the name asked for still holds for ${former}`, async () => {
      const found = await moved(former, 'acme/api').run([
        'ops',
        'interactions',
        'clear',
        '--repo',
        former,
        '--yes',
      ]);

      assert.equal(found.status, 4, found.stdout + found.stderr);
      assert.match(found.stderr, said);
      assert.deepEqual(found.writes, []);
    });
  }
});

describe('an archived repository', { concurrency: true }, () => {
  const archived = (): Fixture =>
    one(organization({ repos: { api: repository({ settings: { archived: true } }) } }));

  for (const [name, command] of writing) {
    test(`${name} says so in its question`, async () => {
      const found = await archived().run(command, 'n\n');

      assert.match(found.stdout, /^acme\/api is archived\.$/mu);
      const other = await one().run(command, 'n\n');
      assert.doesNotMatch(other.stdout, /is archived/u);
    });
  }
});

test('the question of a run names the event, and a repository it came from', async () => {
  const asked = async (head: { full_name: string } | null): Promise<string> => {
    const owner = organization();
    Object.assign(owner.repos.api?.runs?.[0] ?? {}, {
      event: 'pull_request',
      head_repository: head,
    });
    return (await one(owner).run(ops('run', 'cancel', '--run', '7'), 'n\n')).stdout;
  };

  assert.match(await asked({ full_name: 'eli/api' }), /event "pull_request", from "eli\/api"\)/u);
  assert.match(await asked(null), /from a repository that was deleted\)/u);
  assert.doesNotMatch(await asked({ full_name: 'ACME/api' }), / from /u);
});

test('the limit of an organization says it reaches what the policy excludes', async () => {
  const limit = ['--to', 'collaborators_only', '--for', 'one_day'];
  const found = await one().run(['ops', 'interactions', 'limit', ...limit], 'n\n');

  assert.match(found.stdout, /every public repository .*the configuration excludes included/u);
  const narrow = await one().run(ops('interactions', 'limit', ...limit), 'n\n');
  assert.doesNotMatch(narrow.stdout, /every public repository/u);
});

/** A client that answers the reads of one repository, and records what else it is asked. */
function answering(
  ids: number[],
  limit: { status: number; data: unknown },
): { octokit: Octokit; writes: string[] } {
  const writes: string[] = [];
  const request = async (route: string): Promise<unknown> => {
    if (route === 'GET /repos/{owner}/{repo}') {
      const data = {
        id: ids.shift(),
        name: 'api',
        owner: { login: 'acme' },
        full_name: 'acme/api',
        visibility: 'public',
        default_branch: 'main',
      };
      return { status: 200, data };
    }
    if (route.startsWith('GET ')) return limit;
    writes.push(route);
    return { status: 204, data: '' };
  };
  return { octokit: { request } as unknown as Octokit, writes };
}

const quiet = { say: (): void => {}, asks: process.stderr };

test('a repository replaced after the question is left alone', async () => {
  const { octokit, writes } = answering([1, 2], {
    status: 200,
    data: { limit: 'contributors_only', origin: 'repository' },
  });
  const run = await runInteractionClear(
    octokit,
    { owner: 'acme' },
    { repo: 'api', yes: true },
    quiet,
  );

  assert.equal(run.status, 4);
  assert.match(String(run.error?.message), /no longer the repository shown above/u);
  assert.deepEqual(writes, []);
});

test('an empty answer is a failure to read, and 204 or an empty object mean no limit', async () => {
  const show = async (status: number, data: unknown): Promise<unknown> => {
    const { octokit } = answering([1], { status, data });
    const run = await runInteractionShow(octokit, { owner: 'acme' }, { repo: 'api' }, quiet);
    return run.result?.inForce;
  };

  for (const empty of ['', new ArrayBuffer(0), undefined]) {
    await assert.rejects(show(200, empty), /without its content/u);
  }
  assert.equal(await show(204, ''), null);
  assert.equal(await show(200, {}), null);
});

test('a secret of the environment in a dispatch input is sent and never shown', async () => {
  const secret = 'registry-secret-value';
  const env = { OCTOFORM_SECRET_REGISTRY: secret };
  const command = ops('workflow', 'dispatch', '--workflow', '31', '--input', `key=${secret}`);

  for (const format of ['text', 'json']) {
    const found = await one().run([...command, '--yes', '--format', format], undefined, { env });
    assert.equal(found.status, 0, found.stdout + found.stderr);
    assert.ok(!(found.stdout + found.stderr).includes(secret));
    assert.ok(JSON.stringify(found.writes).includes(secret));
  }
  const failing = one();
  failing.edit((state) => {
    const line = 'POST /repos/acme/api/actions/workflows/31/dispatches';
    state.failures = { [line]: 422 };
    state.messages = { [line]: `Unexpected value ${secret}` };
  });
  const refused = await failing.run([...command, '--yes', '--format', 'json'], undefined, { env });
  assert.equal(refused.status, 5, refused.stdout + refused.stderr);
  assert.ok(!(refused.stdout + refused.stderr).includes(secret));
});

test('an address no webhook can have is refused without repeating it', async () => {
  for (const url of [
    'https://user:s3cr3t@hook.example.com/in',
    'ftp://s3cr3t.example.com/',
    's3cr3t',
  ]) {
    for (const command of [
      ops('webhooks', 'deliveries', '--url', url),
      ops('webhooks', 'redeliver', '--url', url, '--delivery', '101', '--format', 'json'),
    ]) {
      const found = await one().run(command);

      assert.equal(found.status, 2, found.stdout + found.stderr);
      assert.ok(!(found.stdout + found.stderr).includes('s3cr3t'), found.stderr);
      assert.deepEqual(found.requests, []);
    }
  }
});

test('an unknown option is named without what follows its equals sign', () => {
  assert.throws(
    () => parseArgs(['plan', '--token=s3cr3t']),
    (error: Error) => error.message === 'Unknown option: --token',
  );
});

test('a GitHub token holding underscores, dots or hyphens is a credential', () => {
  for (const prefix of ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_']) {
    for (const body of ['a'.repeat(36), `${'a1_'.repeat(8)}.${'B-2'.repeat(8)}`]) {
      assert.equal(findCredentialShapedValue({ key: `${prefix}${body}` }), 'key');
    }
    assert.equal(findCredentialShapedValue({ key: `${prefix}${'a.'.repeat(17)}` }), undefined);
  }
});
