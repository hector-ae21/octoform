/** Which token is used, and what is checked about it before a command goes on. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createClient } from '../src/transports/rest.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeState } from './support/fake-github.js';

const config = `version: 1
owners:
  acme:
    defaults: { features: { wiki: false } }
`;

const organization = (): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: { alpha: { settings: { has_wiki: true }, properties: {}, rulesets: [] } },
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
});

const target = (): Fixture => fixture(config, { acme: organization() });

/** A target with a saved plan, and then the token or budget changed. */
async function planned(change: (state: FakeState) => void): Promise<Fixture> {
  const held = target();
  const saved = await held.run(['plan', '--out', 'plan.json']);
  assert.equal(saved.status, 1, saved.stdout + saved.stderr);
  held.edit(change);
  return held;
}

const lowBudget = (state: FakeState): void => {
  state.rateLimit = { remaining: 42, limit: 5000, reset: 1_700_000_000 };
};

const withoutRepo = (state: FakeState): void => {
  state.scopes = 'read:org';
};

interface Document {
  error?: { code: string };
  warnings?: Array<{ code: string; message: string }>;
}

const document = (run: CliRun): Document => JSON.parse(run.stdout) as Document;

const budgetWarnings = (run: CliRun): string[] =>
  (document(run).warnings ?? [])
    .filter((warning) => warning.code === 'github.rate-limit')
    .map((warning) => warning.message);

const applySaved = ['apply', '--plan', 'plan.json', '--yes', '--format', 'json'];

describe('a client stopped while capabilities are inspected', { concurrency: true }, () => {
  const inspect = ['inspect', 'capabilities', '--format', 'json'];

  /** How many requests a whole inspection sends. */
  const whole = async (): Promise<number> => (await target().run(inspect)).requests.length;

  const stops = async (
    change: (state: FakeState, sent: number) => void,
    status: number,
    code: string,
  ): Promise<void> => {
    const sent = await whole();
    const held = target();
    held.edit((state) => {
      change(state, sent - 1);
    });

    const run = await held.run(inspect);

    assert.equal(run.status, status, run.stdout + run.stderr);
    const [owner] = (JSON.parse(run.stdout) as { owners: Array<{ error?: { code: string } }> })
      .owners;
    assert.equal(owner?.error?.code, code);
  };

  test('a token refused after the first requests ends with status 3 and auth.rejected', async () => {
    await stops(
      (state, after) => {
        state.revoked = { token: 'fake-token', after };
      },
      3,
      'auth.rejected',
    );
  });

  test('a request limit spent after the first requests ends with status 5 and github.rate-limit', async () => {
    await stops(
      (state, after) => {
        state.spentLimit = { after, status: 403, reset: Math.floor(Date.now() / 1000) + 3600 };
      },
      5,
      'github.rate-limit',
    );
  });
});

describe('the check of the token', { concurrency: true }, () => {
  test('apply refuses a token without the repo scope with exit 3 and auth.scope, and writes nothing', async () => {
    const held = target();
    held.edit(withoutRepo);
    const run = await held.run(['apply', '--yes', '--format', 'json']);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.equal(document(run).error?.code, 'auth.scope');
    assert.deepEqual(run.writes, []);
  });

  test('apply --plan refuses a token without the repo scope with exit 3 and auth.scope, and writes nothing', async () => {
    const run = await (await planned(withoutRepo)).run(applySaved);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.equal(document(run).error?.code, 'auth.scope');
    assert.deepEqual(run.writes, []);
  });

  test('apply --plan warns when few API requests remain, and asks who the token is only once', async () => {
    const run = await (await planned(lowBudget)).run(applySaved);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(budgetWarnings(run).join(), /only 42\/5000 API requests remain/u);
    assert.match(run.stderr, /Note: only 42\/5000 API requests remain/u);
    assert.equal(run.requests.filter((request) => request.path === '/user').length, 1);
  });

  test('inspect capabilities warns when few API requests remain', async () => {
    const held = target();
    held.edit(lowBudget);
    const run = await held.run(['inspect', 'capabilities', '--format', 'json']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(budgetWarnings(run).join(), /only 42\/5000 API requests remain/u);
  });

  test('inspect capabilities does not fail for a token that lacks a scope', async () => {
    const held = target();
    held.edit((state) => {
      state.scopes = '';
    });
    const run = await held.run(['inspect', 'capabilities']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
  });
});

/** What a run of `plan` sent as `Authorization`, with these variables set. */
async function sentBy(env: NodeJS.ProcessEnv): Promise<string[]> {
  const held = target();
  const run = await held.run(['plan'], undefined, { env });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  return [...new Set(held.state().authorizations)];
}

describe('token order', () => {
  test('GITHUB_TOKEN is sent when both GITHUB_TOKEN and GH_TOKEN are set', async () => {
    assert.deepEqual(
      await sentBy({ GITHUB_TOKEN: 'fake-from-github-token', GH_TOKEN: 'fake-from-gh-token' }),
      ['token fake-from-github-token'],
    );
  });

  test('GH_TOKEN is sent when GITHUB_TOKEN is not set', async () => {
    assert.deepEqual(await sentBy({ GITHUB_TOKEN: undefined, GH_TOKEN: 'fake-from-gh-token' }), [
      'token fake-from-gh-token',
    ]);
  });

  test('a token passed to createClient is sent instead of GITHUB_TOKEN and GH_TOKEN', async () => {
    const { GITHUB_TOKEN, GH_TOKEN } = process.env;
    const real = globalThis.fetch;
    const sent: Array<string | null> = [];
    try {
      process.env.GITHUB_TOKEN = 'fake-from-github-token';
      process.env.GH_TOKEN = 'fake-from-gh-token';
      globalThis.fetch = async (_input, init) => {
        sent.push(new Headers(init?.headers).get('authorization'));
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      };

      await createClient('fake-explicit-token').request('GET /user');
    } finally {
      globalThis.fetch = real;
      restore('GITHUB_TOKEN', GITHUB_TOKEN);
      restore('GH_TOKEN', GH_TOKEN);
    }

    assert.deepEqual(sent, ['token fake-explicit-token']);
  });
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
