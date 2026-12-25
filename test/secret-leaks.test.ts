/** That no secret leaves a run except sealed, whatever happens to it. */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { inspect } from 'node:util';
import { Octokit } from '@octokit/rest';
import { complain, say } from '../src/report/io.js';
import { describeError } from '../src/resources/outcomes.js';
import { register, redact } from '../src/secrets/redaction.js';
import { SecretValue } from '../src/secrets/value.js';
import { applyResilience } from '../src/transports/resilience.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import { publicKeyLine } from './support/public-keys.js';

const TRICKY = 'q"uoted-\\back\\slash\nsecond-line-éñüß-\u001b-escaped';
const PLAIN = 'plain-Secret-Value-4242';
const ENVIRONMENT = { OCTOFORM_SECRET_TRICKY: TRICKY, OCTOFORM_SECRET_PLAIN: PLAIN };

/** Every way a secret, or a line of it, could show up in text. */
const NEEDLES = [TRICKY, PLAIN, ...TRICKY.split('\n')].flatMap((value) => [
  value,
  JSON.stringify(value).slice(1, -1),
  Buffer.from(value).toString('base64'),
  Buffer.from(value).toString('base64url'),
  encodeURIComponent(value),
  new URLSearchParams({ value }).toString().slice('value='.length),
]);

const CONFIG = `
version: 1
owners:
  acme:
    organization:
      webhooks:
        - url: https://one.example.com/
          events: [push]
          secret: { from_env: OCTOFORM_SECRET_TRICKY }
      actions:
        secrets:
          TRICKY: { from_env: OCTOFORM_SECRET_TRICKY, visibility: all }
          PLAIN: { from_env: OCTOFORM_SECRET_PLAIN, visibility: selected, repositories: [thing] }
      dependabot:
        secrets:
          TRICKY: { from_env: OCTOFORM_SECRET_TRICKY, visibility: all }
    defaults:
      webhooks:
        - url: https://two.example.com/
          events: [push]
          secret: { from_env: OCTOFORM_SECRET_PLAIN }
      dependabot:
        secrets:
          PLAIN: { from_env: OCTOFORM_SECRET_PLAIN }
      actions:
        secrets:
          TRICKY: { from_env: OCTOFORM_SECRET_TRICKY }
          PLAIN: { from_env: OCTOFORM_SECRET_PLAIN }
      environments:
        - name: production
          secrets:
            TRICKY: { from_env: OCTOFORM_SECRET_TRICKY }
`;

const account = (config = CONFIG): Fixture =>
  fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: {
        thing: {
          settings: {},
          properties: {},
          rulesets: [],
          environments: [{ name: 'production', reviewers: [] }],
        },
      },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });

const SCOPES = [
  '/repos/acme/thing/actions/secrets',
  '/repos/acme/thing/environments/production/secrets',
  '/orgs/acme/actions/secrets',
  '/repos/acme/thing/dependabot/secrets',
  '/orgs/acme/dependabot/secrets',
  '/repos/acme/thing/codespaces/secrets',
  '/orgs/acme/codespaces/secrets',
];
const PUTS = [
  `PUT ${SCOPES[0]}/TRICKY`,
  `PUT ${SCOPES[0]}/PLAIN`,
  `PUT ${SCOPES[1]}/TRICKY`,
  `PUT ${SCOPES[2]}/TRICKY`,
  `PUT ${SCOPES[2]}/PLAIN`,
  `PUT ${SCOPES[3]}/PLAIN`,
  `PUT ${SCOPES[4]}/TRICKY`,
  'POST /repos/acme/thing/hooks',
  'POST /orgs/acme/hooks',
];
const KEYS = SCOPES.map((scope) => `GET ${scope}/public-key`);

/** What goes wrong: the routes that answer with the plaintext, and how. */
const CASES: Array<[string, string[], number]> = [
  ['nothing fails', [], 200],
  ['the write is refused', PUTS, 422],
  ['the write meets a server error', PUTS, 500],
  ['the public key cannot be read', KEYS, 403],
  ['the network fails', PUTS, 0],
];

/** Every string anywhere in a value, keys included. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, held]) => [key, ...strings(held)]);
}

/** The one place a secret is sent as text: the `config` of a webhook. */
function withoutHookSecrets(requests: CliRun['requests']): CliRun['requests'] {
  return requests.map((request) => {
    if (request.method === 'GET' || !/\/hooks(\/\d+(\/config)?)?$/u.test(request.path)) {
      return request;
    }
    const { secret: _, config, ...body } = (request.body ?? {}) as Record<string, unknown>;
    const { secret: __, ...rest } = (config ?? {}) as Record<string, unknown>;
    return { ...request, body: { ...body, ...(config ? { config: rest } : {}) } };
  });
}

function assertNoSecret(run: CliRun, github: Fixture): void {
  const file = join(github.dir, 'plan.json');
  const saved = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const held = {
    stdout: run.stdout,
    stderr: run.stderr,
    'the saved plan': saved,
    'a request': `${JSON.stringify(withoutHookSecrets(run.requests))}\n${strings(withoutHookSecrets(run.requests)).join('\n')}`,
  };
  for (const [where, text] of Object.entries(held)) {
    for (const needle of NEEDLES) {
      assert.ok(!text.includes(needle), `${JSON.stringify(needle)} is in ${where}:\n${text}`);
    }
  }
}

describe('a run never shows a secret', { concurrency: true }, () => {
  for (const [name, routes, status] of CASES) {
    for (const format of ['text', 'json']) {
      const failing = (): Fixture => {
        const github = account();
        github.edit((state) => {
          state.messages = {};
          for (const route of routes) {
            state.failures[route] = status;
            state.messages[route] = `rejected ${TRICKY} and ${PLAIN} too`;
          }
        });
        return github;
      };
      const run = async (github: Fixture, args: string[]): Promise<CliRun> => {
        const result = await github.run([...args, '--format', format], '', { env: ENVIRONMENT });
        assertNoSecret(result, github);
        return result;
      };
      const reached = (result: CliRun): void => {
        const printed = result.stdout + result.stderr;
        if (routes.length === 0) {
          assert.equal(result.status, 0, printed);
          assert.equal(result.writes.length, PUTS.length, printed);
          return;
        }
        assert.equal(result.status, 5, printed);
        assert.match(printed, /rejected \[secret\] and \[secret\] too/u);
      };

      test(`when ${name}, in ${format}, for plan and apply`, async () => {
        await run(failing(), ['plan']);
        reached(await run(failing(), ['apply', '--yes']));
      });

      test(`when ${name}, in ${format}, for a saved plan`, async () => {
        const github = failing();
        await run(github, ['plan', '--out', 'plan.json']);
        reached(await run(github, ['apply', '--plan', 'plan.json', '--yes']));
      });
    }
  }

  test('not in a question', async () => {
    const github = account(
      'version: 1\nowners: { acme: { defaults: { actions: { secrets: { OLD: { mode: absent }, NEW: { from_env: OCTOFORM_SECRET_PLAIN } } } } } }\n',
    );

    const asked = await github.run(['apply'], '', { env: { OCTOFORM_SECRET_PLAIN: 'change(s)' } });

    assert.match(asked.stdout, /Apply 1 \[secret\]\? \[y\/N\]/u);
  });
});

describe('a private key declared by mistake is never repeated', () => {
  const BODY = 'b3BlbnNzaC1rZXktdjEAAAAAprivatematerial';
  const PRIVATE = `-----BEGIN OPENSSH PRIVATE KEY-----\n${BODY}\n-----END OPENSSH PRIVATE KEY-----`;
  const quoted = JSON.stringify(PRIVATE);
  const block = (indent: string): string =>
    PRIVATE.split('\n')
      .map((line) => `${indent}${line}`)
      .join('\n');
  const key = publicKeyLine('ssh-ed25519', 1);
  const repo = (entry: string): string =>
    `version: 1\nowners:\n  acme:\n    repos:\n      thing:\n        deploy_keys:\n          - ${entry}\n`;

  const positions: Array<[string, string]> = [
    ['key', repo(`{ title: t, key: ${quoted} }`)],
    ['key, as a block', repo(`title: t\n            key: |\n${block('              ')}`)],
    ['key, unindented', repo(`title: t\n            key: |\n${PRIVATE}`)],
    ['title', repo(`{ title: ${quoted}, key: "${key}" }`)],
    ['read_only', repo(`{ title: t, key: "${key}", read_only: ${quoted} }`)],
    ['mode', repo(`{ key: "${key}", mode: ${quoted} }`)],
    ['an unknown value', repo(`{ title: t, key: "${key}", other: ${quoted} }`)],
    ['an unknown key', repo(`{ title: t, key: "${key}", ${quoted}: 1 }`)],
    ['the entry', repo(quoted)],
    ['a list inside the entry', repo(`[${quoted}]`)],
  ];

  for (const [position, config] of positions) {
    test(`as ${position}`, async () => {
      const github = account(config);

      for (const format of ['text', 'json']) {
        const result = await github.run(['plan', '--format', format], '', { env: {} });
        const shown = result.stdout + result.stderr;

        assert.notEqual(result.status, 0, shown);
        assert.ok(!shown.includes(BODY) && !shown.includes('BEGIN OPENSSH'), shown);
        assert.equal(result.requests.length, 0);
      }
    });
  }
});

/** What is printed while `act` runs. */
async function printed(act: () => unknown): Promise<string> {
  const lines: string[] = [];
  const { log, error } = console;
  console.log = console.error = (...values: unknown[]) => {
    lines.push(values.join(' '));
  };
  try {
    await act();
  } finally {
    console.log = log;
    console.error = error;
  }
  return lines.join('\n');
}

describe('each place text goes removes secrets', () => {
  register(TRICKY);
  register(PLAIN);
  const message = `${TRICKY} and ${PLAIN}`;

  for (const [name, write] of [
    ['say', say],
    ['complain', complain],
  ] as const) {
    test(name, async () => {
      assert.equal(await printed(() => write(message)), '[secret] and [secret]');
      assert.equal(await printed(() => write(JSON.stringify(PLAIN))), '"[secret]"');
    });
  }

  test('the description of an error', () => {
    const error = Object.assign(new Error(message), { status: 422 });

    assert.equal(describeError(error), '422: [secret] and [secret]');
  });

  test('the announcement of a wait', async () => {
    register('rate limit reached');
    let sent = 0;
    const octokit = new Octokit({
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
      request: {
        fetch: async () => {
          sent += 1;
          return new Response('{}', {
            status: sent === 1 ? 429 : 200,
            headers: { 'content-type': 'application/json', 'retry-after': '1' },
          });
        },
      },
    });
    applyResilience(octokit, { sleep: async () => {} });

    const said = await printed(() => octokit.request('GET /user'));

    assert.match(said, /GitHub \[secret\]; waiting/u);
  });
});

describe('redaction', () => {
  test('covers the forms output gives a value, and its long lines', () => {
    register('line-number-one\nline-number-two\nshort');

    for (const text of [
      'line-number-one\nline-number-two\nshort',
      'line-number-one\\nline-number-two\\nshort',
      'line-number-one\\x0aline-number-two\\x0ashort',
    ]) {
      assert.equal(redact(`<${text}>`), '<[secret]>');
    }
    assert.equal(redact('line-number-two, short'), '[secret], short');
  });

  test('leaves nothing of two secrets that overlap', () => {
    register('abcdefgh-shared');
    register('shared-ijklmnop');

    assert.equal(redact('(abcdefgh-shared-ijklmnop)'), '([secret])');
  });

  test('leaves a value shorter than four characters', () => {
    register('zqx');

    assert.equal(redact('a zqx b'), 'a zqx b');
  });
});

describe('a secret value', () => {
  const secret = new SecretValue('never-shown-value');

  test('shows a placeholder however it is turned into text', async () => {
    const shown = [
      String(secret),
      `${secret.toString()}`,
      JSON.stringify({ secret }),
      inspect(secret),
      inspect({ held: [secret] }, { depth: 9, showHidden: true }),
      inspect(secret, { customInspect: false, showHidden: true }),
      await printed(() => console.log(secret)),
      await printed(() => console.log(inspect({ a: { b: { c: secret } } }, { depth: 5 }))),
      JSON.stringify({ ...secret }),
      JSON.stringify(Object.keys(secret)),
      JSON.stringify(Object.getOwnPropertyNames(secret)),
    ];

    for (const text of shown) assert.ok(!text.includes('never-shown'), text);
    assert.equal(String(secret), '[secret]');
    assert.equal(JSON.stringify(secret), '"[secret]"');
    assert.equal(inspect(secret), '[secret]');
  });

  test('gives its text only when asked', () => {
    assert.equal(secret.reveal(), 'never-shown-value');
  });
});
