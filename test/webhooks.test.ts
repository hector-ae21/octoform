/** Declaring, planning and applying the webhooks of repositories and organizations. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeHook, FakeOwner, FakeState } from './support/fake-github.js';

const VALUE = 'webhook-secret-value';
const ENVIRONMENT = { OCTOFORM_SECRET_HOOK: VALUE };
const OLD_DATE = '2019-01-01T00:00:00Z';
const URL_ONE = 'https://ci.example.com/github';
const HOOKS = '/repos/acme/thing/hooks';

const policy = (webhooks: string): string =>
  `version: 1\nowners:\n  acme:\n    defaults:\n      webhooks: ${webhooks}\n`;

const organizationPolicy = (webhooks: string): string =>
  `version: 1\nowners:\n  acme:\n    organization:\n      webhooks: ${webhooks}\n`;

const hook = (over: Partial<FakeHook['config']> = {}, id = 7): FakeHook => ({
  id,
  active: true,
  events: ['push'],
  updated_at: OLD_DATE,
  config: { url: URL_ONE, content_type: 'form', insecure_ssl: '0', ...over },
});

function account(config: string, hooks: FakeHook[] = [], over: Partial<FakeOwner> = {}): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], hooks } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      ...over,
    },
  });
}

const run = (
  github: Fixture,
  args: string[],
  env: NodeJS.ProcessEnv = ENVIRONMENT,
): Promise<CliRun> => github.run(args, '', { env });

const stored = (state: FakeState): FakeHook[] => state.owners.acme?.repos.thing?.hooks ?? [];

const written = (result: CliRun): string[] =>
  result.writes.map((request) => `${request.method} ${request.path}`);

const bodies = (result: CliRun): unknown[] => result.writes.map((request) => request.body);

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  operation: string;
  risk: string;
  valueFrom?: string;
  blockedCode?: string;
  warningCode?: string;
  outcome?: string;
  error?: string;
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
  documentOf(await run(github, ['plan', '--format', 'json'], {}));

async function applied(github: Fixture): Promise<CliRun> {
  const result = await run(github, ['apply', '--yes', '--allow-destructive']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function converged(github: Fixture): Promise<void> {
  const { changes, blocked } = await planned(github);
  assert.deepEqual([changes, blocked], [[], []]);
}

const keysOf = (changes: Listed[]): string[] => changes.map((change) => change.key);

const SIGNED = `[{ url: "${URL_ONE}", secret: { from_env: OCTOFORM_SECRET_HOOK } }]`;

describe('creating and removing a webhook', () => {
  test('is created with its secret in one request', async () => {
    const github = account(
      policy(
        `[{ url: "${URL_ONE}", events: [push, release], content_type: json, secret: { from_env: OCTOFORM_SECRET_HOOK } }]`,
      ),
    );

    const [change] = (await planned(github)).changes;
    assert.equal(change?.key, `webhooks.${URL_ONE}`);
    assert.equal(change.risk, 'sensitive');
    assert.equal(change.valueFrom, 'OCTOFORM_SECRET_HOOK');

    const result = await applied(github);

    assert.deepEqual(written(result), [`POST ${HOOKS}`]);
    assert.deepEqual(bodies(result), [
      {
        name: 'web',
        config: { url: URL_ONE, content_type: 'json', secret: VALUE },
        events: ['push', 'release'],
      },
    ]);
    assert.ok(!(result.stdout + result.stderr).includes(VALUE));
    await converged(github);
  });

  test('needs events', async () => {
    const github = account(policy(`[{ url: "${URL_ONE}" }]`));

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.equal(blocked[0]?.blockedCode, 'declaration.missing');
  });

  test('is removed where the policy says absent, and others are left alone', async () => {
    const other = hook({ url: 'https://other.example.com/token-in-path' }, 8);
    const github = account(policy(`[{ url: "${URL_ONE}", mode: absent }]`), [hook(), other]);

    const result = await run(github, ['plan', '--format', 'json']);
    assert.ok(!result.stdout.includes('token-in-path'), result.stdout);
    const [change] = documentOf(result).changes;
    assert.deepEqual([change?.operation, change?.risk], ['delete', 'destructive']);

    assert.deepEqual(written(await applied(github)), [`DELETE ${HOOKS}/7`]);
    assert.equal(stored(github.state()).length, 1);
    await converged(github);
  });

  test('is blocked where two stored hooks have the URL', async () => {
    for (const declared of ['events: [push]', 'mode: absent']) {
      const github = account(policy(`[{ url: "${URL_ONE}", ${declared} }]`), [hook(), hook({}, 8)]);

      const { changes, blocked } = await planned(github);

      assert.deepEqual(changes, []);
      assert.equal(blocked[0]?.blockedCode, 'conflict.state');
    }
  });

  test('warns about an unencrypted URL and an unverified certificate', async () => {
    const github = account(
      policy(
        '[{ url: "http://plain.example.com/", events: [push] }, { url: "https://lax.example.com/", events: [push], insecure_ssl: true }]',
      ),
    );

    assert.deepEqual(
      (await planned(github)).changes.map((change) => change.warningCode),
      ['webhook.plain-http', 'webhook.unverified-tls'],
    );
  });
});

describe('updating a webhook', () => {
  const EVERYTHING = `[{ url: "${URL_ONE}", rename_from: ["https://old.example.com/github"], events: [release, push], active: false, content_type: json, insecure_ssl: false }]`;

  test('writes the events before a new address, and keeps the secret', async () => {
    const github = account(policy(EVERYTHING), [
      hook({ url: 'https://old.example.com/github', insecure_ssl: '1', secret: 'kept' }),
    ]);

    assert.deepEqual(keysOf((await planned(github)).changes), [
      `webhooks.${URL_ONE}.url`,
      `webhooks.${URL_ONE}.events`,
      `webhooks.${URL_ONE}.active`,
      `webhooks.${URL_ONE}.content_type`,
      `webhooks.${URL_ONE}.insecure_ssl`,
    ]);

    const result = await applied(github);

    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7`, `PATCH ${HOOKS}/7/config`]);
    assert.deepEqual(bodies(result), [
      { events: ['release', 'push'], active: false },
      { url: URL_ONE, content_type: 'json', insecure_ssl: '0' },
    ]);
    assert.equal(stored(github.state())[0]?.config.secret, 'kept');
    await converged(github);
  });

  test('is applied from a saved plan, which keeps the secret', async () => {
    const github = account(policy(EVERYTHING), [hook({ secret: 'kept' })]);
    await run(github, ['plan', '--out', 'plan.json'], {});

    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes'], {});

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(stored(github.state())[0]?.config.secret, 'kept');
    await converged(github);
  });

  test('compares events as a set and only what is declared', async () => {
    const github = account(policy(`[{ url: "${URL_ONE}", events: [b, a] }]`), [
      { ...hook({ secret: 'kept' }), events: ['a', 'b'] },
    ]);

    await converged(github);
  });

  test('sets a secret where there is none', async () => {
    const github = account(policy(SIGNED), [hook()]);

    const result = await applied(github);

    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7/config`]);
    assert.deepEqual(bodies(result), [{ secret: VALUE }]);
    await converged(github);
  });

  test('rotates a secret only once the hook is older than updated_since', async () => {
    const rotating = `[{ url: "${URL_ONE}", events: [release], secret: { from_env: OCTOFORM_SECRET_HOOK, updated_since: 2020-06-01 } }]`;
    const github = account(policy(rotating), [hook({ secret: 'old' })]);

    const result = await applied(github);

    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7/config`, `PATCH ${HOOKS}/7`]);
    assert.equal(stored(github.state())[0]?.config.secret, VALUE);
    await converged(github);
  });

  for (const saved of [false, true]) {
    test(`changes nothing of a hook whose rotation has no value, for apply${saved ? ' --plan' : ''}`, async () => {
      const rotating = `[{ url: "${URL_ONE}", events: [release], content_type: json, secret: { from_env: OCTOFORM_SECRET_HOOK, updated_since: 2020-06-01 } }]`;
      const github = account(policy(rotating), [hook({ secret: 'old' })]);
      if (saved) await run(github, ['plan', '--out', 'plan.json'], {});

      const result = await run(
        github,
        saved ? ['apply', '--plan', 'plan.json', '--yes'] : ['apply', '--yes'],
        { OCTOFORM_SECRET_HOOK: undefined },
      );

      assert.equal(result.status, 4, result.stdout + result.stderr);
      assert.deepEqual(result.writes, []);
      assert.equal(stored(github.state())[0]?.updated_at, OLD_DATE);
    });
  }

  test('does not send the events when the configuration is refused', async () => {
    const rotating = `[{ url: "${URL_ONE}", events: [release], secret: { from_env: OCTOFORM_SECRET_HOOK, updated_since: 2020-06-01 } }]`;
    const github = account(policy(rotating), [hook({ secret: 'old' })]);
    github.edit((state) => {
      state.failures[`PATCH ${HOOKS}/7/config`] = 422;
      state.messages = { [`PATCH ${HOOKS}/7/config`]: `rejected ${VALUE}` };
    });

    const result = await run(github, ['apply', '--yes', '--format', 'json']);

    assert.equal(result.status, 5, result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(VALUE));
    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7/config`]);
    assert.deepEqual(
      Object.fromEntries(
        documentOf(result).outcomes.map(({ key, outcome, blockedCode }) => [
          key.slice(key.lastIndexOf('.') + 1),
          [outcome, blockedCode ?? null],
        ]),
      ),
      { events: ['blocked', 'dependency.failed'], secret: ['failed', null] },
    );
  });

  test('reports a secret GitHub removed, and sets it again', async () => {
    const github = account(
      organizationPolicy(
        `[{ url: "${URL_ONE}", events: [release], secret: { from_env: OCTOFORM_SECRET_HOOK } }]`,
      ),
      [],
      { hooks: [hook({ secret: 'old' })], dropsHookSecrets: true },
    );

    const result = await run(github, ['apply', '--yes', '--format', 'json']);

    assert.equal(result.status, 5, result.stderr);
    assert.match(documentOf(result).outcomes[0]?.error ?? '', /removed the secret.*apply again/u);
    assert.deepEqual(keysOf((await planned(github)).changes), [
      `organization.webhooks.${URL_ONE}.secret`,
    ]);
  });

  test('removes a secret with the rest of the configuration whole', async () => {
    const github = account(
      policy(`[{ url: "${URL_ONE}", content_type: json, secret: { mode: absent } }]`),
      [hook({ insecure_ssl: '1', secret: 'old' })],
    );

    const { changes } = await planned(github);
    assert.deepEqual(
      changes.map((change) => change.risk),
      ['sensitive', 'destructive'],
    );
    const result = await applied(github);

    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7`]);
    assert.deepEqual(bodies(result), [
      { config: { url: URL_ONE, content_type: 'json', insecure_ssl: '1' } },
    ]);
    assert.equal(stored(github.state())[0]?.config.secret, undefined);
    await converged(github);
  });
});

describe('the webhooks of an organization', () => {
  test('are created and converge', async () => {
    const github = account(organizationPolicy(`[{ url: "${URL_ONE}", events: ["*"] }]`));

    assert.deepEqual(written(await applied(github)), ['POST /orgs/acme/hooks']);
    await converged(github);
  });

  test('do not exist on a personal account', async () => {
    const github = account(organizationPolicy(`[{ url: "${URL_ONE}", events: [push] }]`), [], {
      kind: 'user',
    });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(
      blocked.map((change) => change.blockedCode),
      ['unsupported.owner-kind'],
    );
  });

  test('are blocked when they cannot be listed', async () => {
    const github = account(organizationPolicy(`[{ url: "${URL_ONE}", events: [push] }]`));
    github.edit((state) => {
      state.failures['GET /orgs/acme/hooks'] = 403;
    });

    assert.equal((await planned(github)).blocked[0]?.blockedCode, 'read.forbidden');
  });
});

describe('a webhook in the configuration', () => {
  const load = (text: string): unknown => {
    const file = join(mkdtempSync(join(tmpdir(), 'octoform-config-')), 'octoform.yml');
    writeFileSync(file, text);
    return loadConfig(file);
  };
  const LITERAL = 'pasted-literal-value';
  const url = 'url: "https://a.example.com/"';
  const CASES: Array<[string, string, RegExp]> = [
    ['no url', '{ events: [push] }', /needs a "url"/u],
    ['a relative url', '{ url: /hooks }', /http or https/u],
    ['another protocol', '{ url: "ftp://a.example.com/" }', /http or https/u],
    ['user information', `{ url: "https://u:${LITERAL}@a.example.com/" }`, /user information/u],
    ['a bad rename_from', `{ ${url}, rename_from: [${LITERAL}] }`, /rename_from/u],
    ['no events', `{ ${url}, events: [] }`, /at least one/u],
    ['an event twice', `{ ${url}, events: [push, push] }`, /twice/u],
    ['* among others', `{ ${url}, events: ["*", push] }`, /stands alone/u],
    ['a literal secret', `{ ${url}, secret: ${LITERAL} }`, /never holds the value/u],
    ['a wrong from_env', `{ ${url}, secret: { from_env: ${LITERAL} } }`, /"from_env"/u],
    ['an unknown secret key', `{ ${url}, secret: { ${LITERAL}: 1 } }`, /has a key other than/u],
    ['a removal with more', `{ ${url}, mode: absent, active: true }`, /takes only "url"/u],
  ];

  for (const [name, declaration, expected] of CASES) {
    for (const build of [policy, organizationPolicy]) {
      test(`refuses ${name} in ${build === policy ? 'a policy' : 'an organization'}`, () => {
        assert.throws(
          () => load(build(`[${declaration}]`)),
          (error: Error) => {
            assert.match(error.message, expected);
            assert.ok(!error.message.includes(LITERAL), error.message);
            return true;
          },
        );
      });
    }
  }

  test('refuses two entries for one URL', () => {
    for (const build of [policy, organizationPolicy]) {
      assert.throws(
        () => load(build('[{ url: "https://A.example.com" }, { url: "https://a.example.com/" }]')),
        /one name/u,
      );
    }
  });

  test('keeps the text of a broken file that declares a secret to itself', () => {
    assert.throws(
      () => load(policy(`[{ secret: ${LITERAL}: [ }]`)),
      (error: Error) => !error.message.includes(LITERAL),
    );
  });
});

describe('changing the address of a webhook', () => {
  const NEW = 'https://new.example.com/github';
  const moved = (more: string): Fixture =>
    account(policy(`[{ url: "${NEW}", rename_from: ["${URL_ONE}"], ${more} }]`), [
      { ...hook(), active: false },
    ]);
  const outcomesOfRun = async (github: Fixture): Promise<unknown[]> =>
    documentOf(await run(github, ['apply', '--yes', '--format', 'json'])).outcomes.map(
      ({ key, outcome, blockedCode }) => [
        key.slice(key.lastIndexOf('.') + 1),
        outcome,
        blockedCode,
      ],
    );

  test('turns a webhook on only once it points to the new receiver', async () => {
    const github = moved('active: true');

    const result = await applied(github);

    assert.deepEqual(written(result), [`PATCH ${HOOKS}/7/config`, `PATCH ${HOOKS}/7`]);
    assert.deepEqual(bodies(result)[1], { active: true });
    await converged(github);
  });

  test('does not turn it on when the address was not written', async () => {
    const github = moved('events: [release], active: true');
    github.edit((state) => {
      state.failures[`PATCH ${HOOKS}/7/config`] = 500;
    });

    assert.deepEqual(await outcomesOfRun(github), [
      ['events', 'applied', undefined],
      ['url', 'failed', undefined],
      ['active', 'blocked', 'dependency.failed'],
    ]);
    assert.equal(stored(github.state())[0]?.active, false);
  });

  test('keeps the old receiver when the events were not written', async () => {
    const github = moved('events: [release]');
    github.edit((state) => {
      state.failures[`PATCH ${HOOKS}/7`] = 500;
    });

    assert.deepEqual(await outcomesOfRun(github), [
      ['events', 'failed', undefined],
      ['url', 'blocked', 'dependency.failed'],
    ]);
    assert.equal(stored(github.state())[0]?.config.url, URL_ONE);
  });
});
