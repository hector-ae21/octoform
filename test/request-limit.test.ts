/** A run whose request limit is spent part way, with a reset too far off to wait for. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRequest } from './support/fake-github.js';

const RESET = Math.floor(Date.now() / 1000) + 3600;

/** The reset the client names, which it derives from the wait it was asked for. */
const NAMED = new RegExp(`resets at ${new Date(RESET * 1000).toISOString().slice(0, 15)}`);

const NAMES = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];

function organization(id: number): FakeOwner {
  return {
    id,
    kind: 'org',
    settings: {},
    repos: Object.fromEntries(
      NAMES.map((name) => [name, { settings: { has_wiki: true }, properties: {}, rulesets: [] }]),
    ),
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const CONFIG =
  'owner: acme\ndefaults:\n  features: { wiki: false }\n  security: { vulnerability_alerts: true }\n';

const one = (): Fixture => fixture(CONFIG, { acme: organization(11) });

/** Where in a run the first request about a repository is. */
function firstAbout(run: CliRun, repo: string, method = 'GET'): number {
  const at = run.requests.findIndex(
    (request) => request.method === method && request.path.startsWith(`/repos/acme/${repo}`),
  );
  assert.notEqual(at, -1, `no ${method} request about ${repo}`);
  return at;
}

/** Let the next run have `allowed` requests answered and no more. */
function spendAfter(target: Fixture, allowed: number, status: 403 | 429 = 403): void {
  target.edit((state) => {
    state.spentLimit = { after: state.requests.length + allowed, status, reset: RESET };
  });
}

const writes = (requests: readonly FakeRequest[]): FakeRequest[] =>
  requests.filter((request) => request.method !== 'GET' && request.path !== '/graphql');

interface Document {
  owners: Array<{
    result: {
      changes: Array<{ repo?: string }>;
      blocked: Array<{ repo?: string }>;
      errors: Array<{ repo: string; message: string }>;
    };
  }>;
}

/** What may still be on its way when the first refusal arrives. */
const IN_FLIGHT = 8;

const serial = ['--concurrency', '1'];

describe('a spent request limit', { concurrency: true }, () => {
  for (const status of [403, 429] as const) {
    test(`plan stops reading and reports the rest as not read (${status})`, async () => {
      const target = one();
      const whole = await target.run(['plan', ...serial]);
      const allowed = firstAbout(whole, 'r3') + 1;
      spendAfter(target, allowed, status);

      const run = await target.run(['plan', ...serial, '--format', 'json']);

      assert.equal(run.status, 4, run.stdout + run.stderr);
      const [{ result } = assert.fail(run.stdout)] = (JSON.parse(run.stdout) as Document).owners;
      assert.deepEqual(
        result.errors.map((error) => error.repo.replace('acme/', '')),
        ['r3', 'r4', 'r5', 'r6'],
      );
      for (const { message } of result.errors) assert.match(message, NAMED);
      for (const change of [...result.changes, ...result.blocked]) {
        assert.match(change.repo ?? '', /r[12]$/);
      }
      assert.ok(run.requests.length <= allowed + IN_FLIGHT, `${run.requests.length} requests`);
      assert.deepEqual(writes(run.requests), []);
    });
  }

  test('plan fails the owner when the limit is spent before the repositories', async () => {
    const target = one();
    spendAfter(target, 2);

    const run = await target.run(['plan']);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stdout + run.stderr, NAMED);
    assert.ok(run.requests.length <= 2 + IN_FLIGHT);
  });

  test('no further owner is asked about once the limit is spent', async () => {
    const config =
      'version: 1\nowners:\n  acme:\n  globex:\ndefaults: { features: { wiki: false } }\n';
    const target = fixture(config, { acme: organization(11), globex: organization(12) });
    const whole = await target.run(['plan', ...serial]);
    const allowed = firstAbout(whole, 'r3') + 1;
    spendAfter(target, allowed);

    const run = await target.run(['plan', ...serial]);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stdout + run.stderr, NAMED);
    assert.equal(
      run.requests.filter((request) => request.path.startsWith('/repos/globex/')).length,
      0,
    );
    assert.ok(run.requests.length <= allowed + IN_FLIGHT);
  });

  test('apply writes nothing when the limit is spent while it reads', async () => {
    const target = one();
    const whole = await target.run(['plan', ...serial]);
    spendAfter(target, firstAbout(whole, 'r3') + 1);

    const run = await target.run(['apply', '--yes', ...serial]);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stdout + run.stderr, NAMED);
    assert.deepEqual(writes(run.requests), []);
  });

  test('apply sends no further write once the limit is spent', async () => {
    const whole = await one().run(['apply', '--yes', ...serial]);
    const allowed = whole.requests.findIndex((request) => request.method === 'PATCH') + 1;
    assert.ok(allowed > 0);
    const target = one();
    spendAfter(target, allowed);

    const run = await target.run(['apply', '--yes', ...serial]);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stdout + run.stderr, NAMED);
    assert.ok(writes(run.requests).length <= 2, JSON.stringify(writes(run.requests)));
    assert.ok(run.requests.length <= allowed + 1, `${run.requests.length} requests`);
  });

  test('apply --plan writes nothing when the limit is spent on the second reading', async () => {
    const target = one();
    const saved = await target.run(['plan', '--out', 'plan.json', ...serial]);
    assert.equal(saved.status, 1, saved.stdout + saved.stderr);
    spendAfter(target, firstAbout(saved, 'r3') + 1);

    const run = await target.run(['apply', '--plan', 'plan.json', '--yes', ...serial]);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stdout + run.stderr, NAMED);
    assert.doesNotMatch(run.stdout + run.stderr, /changed since/);
    assert.deepEqual(writes(run.requests), []);
  });
});
