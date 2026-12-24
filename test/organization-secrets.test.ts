/** Declaring, planning, applying and rotating the secrets of an organization. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOrganizationSecret, FakeState } from './support/fake-github.js';
import { opened } from './support/secret-keys.js';

const VALUE = 'organization-secret-value';
const ENVIRONMENT = { OCTOFORM_SECRET_NPM: VALUE };
const API = 11_000;
const WEB = 11_001;
const OLD_DATE = '2019-01-01T00:00:00Z';
const BASE = '/orgs/acme/actions/secrets';

const policy = (secrets: string): string =>
  `version: 1\nowners:\n  acme:\n    organization:\n      actions:\n        secrets: ${secrets}\n`;

const stored = (
  name: string,
  visibility: string,
  repositories?: number[],
): FakeOrganizationSecret => ({
  name,
  updated_at: OLD_DATE,
  visibility,
  encrypted_value: 'untouched',
  key_id: 'old',
  ...(repositories ? { repositories } : {}),
});

function account(secrets: string, held: FakeOrganizationSecret[] = []): Fixture {
  const repository = { settings: {}, properties: {}, rulesets: [] };
  return fixture(policy(secrets), {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { api: { ...repository }, web: { ...repository } },
      secrets: held,
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

const run = (
  github: Fixture,
  args: string[],
  env: NodeJS.ProcessEnv = ENVIRONMENT,
): Promise<CliRun> => github.run(args, '', { env });

const secretsOf = (state: FakeState): FakeOrganizationSecret[] => state.owners.acme?.secrets ?? [];

const written = (result: CliRun): string[] =>
  result.writes.map((request) => `${request.method} ${request.path}`);

const sent = (result: CliRun): Record<string, unknown> =>
  (result.writes[0]?.body ?? {}) as Record<string, unknown>;

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  operation: string;
  risk: string;
  valueFrom?: string;
  blockedCode?: string;
}

async function planned(github: Fixture): Promise<{ changes: Listed[]; blocked: Listed[] }> {
  const result = await run(github, ['plan', '--format', 'json'], {});
  const { owners } = JSON.parse(result.stdout) as {
    owners: Array<{ result: { changes?: Listed[]; blocked?: Listed[] } }>;
  };
  return {
    changes: owners[0]?.result.changes ?? [],
    blocked: owners[0]?.result.blocked ?? [],
  };
}

const summary = ({ key, operation, risk, from, to, valueFrom }: Listed): unknown => ({
  key,
  operation,
  risk,
  from,
  to,
  valueFrom,
});

async function applied(github: Fixture): Promise<CliRun> {
  const result = await run(github, ['apply', '--yes', '--allow-destructive']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function converged(github: Fixture): Promise<void> {
  assert.deepEqual(await planned(github), { changes: [], blocked: [] });
}

const KEY = 'organization.actions.secrets.NPM_TOKEN';
const SELECTED =
  '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, updated_since: 2020-06-01, visibility: selected, repositories: [api] } }';

describe('the secrets of an organization', () => {
  test('creates a secret with its access in one request', async () => {
    const github = account(
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, visibility: selected, repositories: [api, web] }, OLD: { mode: absent } }',
      [stored('OLD', 'all')],
    );

    assert.deepEqual((await planned(github)).changes.map(summary), [
      {
        key: KEY,
        operation: 'create',
        risk: 'sensitive',
        from: null,
        to: 'value from OCTOFORM_SECRET_NPM, selected: api, web',
        valueFrom: 'OCTOFORM_SECRET_NPM',
      },
      {
        key: 'organization.actions.secrets.OLD',
        operation: 'delete',
        risk: 'destructive',
        from: `set ${OLD_DATE}, all`,
        to: null,
        valueFrom: undefined,
      },
    ]);

    const result = await applied(github);

    assert.deepEqual(written(result), [`PUT ${BASE}/NPM_TOKEN`, `DELETE ${BASE}/OLD`]);
    const [secret] = secretsOf(github.state());
    assert.deepEqual([secret?.visibility, secret?.repositories], ['selected', [API, WEB]]);
    assert.equal(secret && (await opened(secret)), VALUE);
    await converged(github);
  });

  test('sends a value with the narrowed list in one request', async () => {
    const github = account(SELECTED, [stored('NPM_TOKEN', 'selected', [API, WEB])]);

    assert.deepEqual((await planned(github)).changes.map(summary), [
      {
        key: KEY,
        operation: 'update',
        risk: 'sensitive',
        from: `set ${OLD_DATE}, selected: api, web`,
        to: 'value from OCTOFORM_SECRET_NPM, selected: api',
        valueFrom: 'OCTOFORM_SECRET_NPM',
      },
    ]);

    const result = await applied(github);

    assert.deepEqual(written(result), [`PUT ${BASE}/NPM_TOKEN`]);
    assert.deepEqual(sent(result).selected_repository_ids, [API]);
    await converged(github);
  });

  test('sends the value again to change the visibility', async () => {
    const github = account(
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, visibility: private } }',
      [stored('NPM_TOKEN', 'selected', [API])],
    );

    const [change] = (await planned(github)).changes;
    assert.equal(change?.operation, 'update');
    assert.equal(change?.to, 'value from OCTOFORM_SECRET_NPM, private');
    assert.equal(change?.valueFrom, 'OCTOFORM_SECRET_NPM');
    await applied(github);

    assert.equal(secretsOf(github.state())[0]?.visibility, 'private');
    await converged(github);
  });

  test('repeats the stored access the policy leaves out when it rotates', async () => {
    const github = account(
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, updated_since: 2020-06-01 } }',
      [stored('NPM_TOKEN', 'selected', [WEB])],
    );

    const result = await applied(github);

    assert.equal(sent(result).visibility, 'selected');
    assert.deepEqual(sent(result).selected_repository_ids, [WEB]);
    await converged(github);
  });

  test('changes a list on its own when no value is sent', async () => {
    const github = account(
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, visibility: selected, repositories: [api, web] } }',
      [stored('NPM_TOKEN', 'selected', [API])],
    );

    assert.deepEqual((await planned(github)).changes.map(summary), [
      {
        key: `${KEY}.repositories`,
        operation: 'update',
        risk: 'sensitive',
        from: ['api'],
        to: ['api', 'web'],
        valueFrom: undefined,
      },
    ]);

    const result = await run(github, ['apply', '--yes'], {});

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(written(result), [`PUT ${BASE}/NPM_TOKEN/repositories`]);
    assert.ok(result.requests.every((request) => !request.path.endsWith('/public-key')));
    assert.equal(secretsOf(github.state())[0]?.encrypted_value, 'untouched');
    await converged(github);
  });

  test('takes a list only for a secret that selects repositories', async () => {
    for (const since of ['', 'updated_since: 2020-06-01, ']) {
      const github = account(
        `{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, ${since}repositories: [api] } }`,
        [stored('NPM_TOKEN', 'all')],
      );

      const { changes, blocked } = await planned(github);

      assert.deepEqual(changes, []);
      assert.equal(blocked[0]?.blockedCode, 'declaration.missing');
      assert.equal(blocked[0]?.valueFrom, undefined);
    }
  });

  test('blocks a new secret without a visibility, and an unknown repository', async () => {
    const github = account(
      '{ BARE: { from_env: OCTOFORM_SECRET_NPM }, LOST: { from_env: OCTOFORM_SECRET_NPM, visibility: selected, repositories: [nowhere] } }',
    );

    const { blocked } = await planned(github);

    assert.deepEqual(
      blocked.map(({ blockedCode, valueFrom }) => [blockedCode, valueFrom]),
      [
        ['declaration.missing', undefined],
        ['reference.not-found', undefined],
      ],
    );
  });

  test('blocks what depends on a list it cannot read', async () => {
    for (const declared of [
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, updated_since: 2020-06-01 } }',
      '{ NPM_TOKEN: { from_env: OCTOFORM_SECRET_NPM, repositories: [api] } }',
    ]) {
      const github = account(declared, [stored('NPM_TOKEN', 'selected', [API])]);
      github.edit((state) => {
        state.failures[`GET ${BASE}/NPM_TOKEN/repositories`] = 403;
      });

      const { changes, blocked } = await planned(github);

      assert.deepEqual(changes, []);
      assert.equal(blocked.length, 1);
      assert.equal(blocked[0]?.blockedCode, 'read.forbidden');
    }
  });

  test('blocks every secret when they cannot be listed', async () => {
    const github = account(SELECTED);
    github.edit((state) => {
      state.failures[`GET ${BASE}`] = 403;
    });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(
      blocked.map(({ key, blockedCode }) => [key, blockedCode]),
      [[KEY, 'read.forbidden']],
    );
  });

  for (const saved of [false, true]) {
    test(`blocks a value that is not set, for apply${saved ? ' --plan' : ''}`, async () => {
      const github = account(SELECTED);
      if (saved) await run(github, ['plan', '--out', 'plan.json'], {});

      const result = await run(
        github,
        saved ? ['apply', '--plan', 'plan.json', '--yes'] : ['apply', '--yes'],
        { OCTOFORM_SECRET_NPM: undefined },
      );

      assert.equal(result.status, 4, result.stdout + result.stderr);
      assert.match(result.stdout, /^ {2}acme {2}organization\.actions\.secrets\.NPM_TOKEN/mu);
      assert.deepEqual(result.writes, []);
    });
  }

  test('applies a saved plan that changes only the organization', async () => {
    const github = account(SELECTED);
    await run(github, ['plan', '--out', 'plan.json'], {});

    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(written(result), [`PUT ${BASE}/NPM_TOKEN`]);
    await converged(github);
  });
});

describe('a secret of an organization in the configuration', () => {
  const load = (secrets: string): unknown => {
    const file = join(mkdtempSync(join(tmpdir(), 'octoform-config-')), 'octoform.yml');
    writeFileSync(file, policy(secrets));
    return loadConfig(file);
  };
  const LITERAL = 'pasted-literal-value';
  const CASES: Array<[string, string, RegExp]> = [
    ['no from_env', '{ visibility: all }', /needs a "from_env"/u],
    ['a literal', LITERAL, /never holds the value/u],
    ['a wrong from_env', `{ from_env: ${LITERAL} }`, /"from_env"/u],
    [
      'a wrong updated_since',
      `{ from_env: OCTOFORM_SECRET_NPM, updated_since: ${LITERAL} }`,
      /"updated_since"/u,
    ],
    ['an unknown key', `{ ${LITERAL}: 1 }`, /has a key other than/u],
    ['a removal with access', '{ mode: absent, visibility: all }', /takes no other key/u],
    ['an unknown visibility', `{ visibility: ${LITERAL} }`, /"visibility"/u],
    [
      'selected without a list',
      '{ from_env: OCTOFORM_SECRET_NPM, visibility: selected }',
      /without "repositories"/u,
    ],
    [
      'a list for all',
      '{ from_env: OCTOFORM_SECRET_NPM, visibility: all, repositories: [api] }',
      /with "visibility: all"/u,
    ],
    [
      'a name twice',
      '{ from_env: OCTOFORM_SECRET_NPM, visibility: selected, repositories: [api, API] }',
      /secrets\.TOKEN\.repositories/u,
    ],
    [
      'an owner in a name',
      '{ from_env: OCTOFORM_SECRET_NPM, repositories: [acme/api] }',
      /without their owner/u,
    ],
  ];

  for (const [name, declaration, expected] of CASES) {
    test(`refuses ${name}`, () => {
      assert.throws(
        () => load(`{ TOKEN: ${declaration} }`),
        (error: Error) => {
          assert.match(error.message, expected);
          assert.ok(!error.message.includes(LITERAL), error.message);
          return true;
        },
      );
    });
  }
});
