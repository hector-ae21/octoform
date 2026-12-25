/** Declaring, planning, applying and rotating the secrets of repositories and environments. */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig, resolvePolicy } from '../src/config/resolve.js';
import { redact } from '../src/secrets/redaction.js';
import { checkAvailability } from '../src/commands/availability.js';
import { readSecret } from '../src/secrets/environment.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeRepository, FakeSecret, FakeState } from './support/fake-github.js';
import { REPOSITORY } from './support/resource-stubs.js';
import { opened } from './support/secret-keys.js';
import type { Change, ResolvedConfig } from '../src/types/index.js';

const VALUE = 'first-secret-value';
const OTHER = 'other-secret-value';
const ENVIRONMENT = { OCTOFORM_SECRET_ONE: VALUE, OCTOFORM_SECRET_TWO: OTHER };

const POLICY = `
version: 1
owners:
  acme:
    defaults:
      actions:
        secrets:
          DEPLOY_KEY: { from_env: OCTOFORM_SECRET_ONE }
          API_TOKEN: { from_env: OCTOFORM_SECRET_TWO, updated_since: 2020-06-01 }
          OLD_TOKEN: { mode: absent }
      environments:
        - name: production
          secrets:
            DATABASE_URL: { from_env: OCTOFORM_SECRET_ONE }
`;

const stored = (name: string, updated_at = '2019-01-01T00:00:00Z'): FakeSecret => ({
  name,
  updated_at,
  encrypted_value: 'untouched',
  key_id: 'old',
});

test('a change whose variable is not set is blocked and carries nothing to send', () => {
  const planned: Change = {
    id: 'acme/thing#actions.secrets.TOKEN',
    owner: 'acme',
    repo: 'thing',
    key: 'actions.secrets.TOKEN',
    operation: 'create',
    risk: 'normal',
    prerequisites: [],
    from: null,
    to: 'set',
    valueFrom: 'OCTOFORM_SECRET_NEVER_SET',
  };

  const { ready, unavailable } = checkAvailability([
    { ...planned, payload: { name: 'TOKEN' } } as Change,
  ]);

  assert.deepEqual(ready, []);
  assert.deepEqual(
    unavailable.map((change) => [change.id, change.blockedCode, 'payload' in change]),
    [[planned.id, 'secret.unavailable', false]],
  );
});

function account(config: string, repository: Partial<FakeRepository> = {}): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], ...repository } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

const thing = (state: FakeState): FakeRepository =>
  state.owners.acme?.repos.thing as FakeRepository;

const environmentSecrets = (state: FakeState): FakeSecret[] =>
  (thing(state).environments?.[0]?.secrets ?? []) as FakeSecret[];

const writtenPaths = (run: CliRun): string[] =>
  run.writes.map((request) => `${request.method} ${request.path}`).sort();

const keysAsked = (run: CliRun): string[] =>
  run.requests.map((request) => request.path).filter((path) => path.endsWith('/public-key'));

const run = (
  github: Fixture,
  args: string[],
  env: NodeJS.ProcessEnv = ENVIRONMENT,
): Promise<CliRun> => github.run(args, '', { env });

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  operation: string;
  risk: string;
  valueFrom?: string;
  outcome?: string;
  blockedCode?: string;
  blocked?: string;
}

function documentOf(result: CliRun): {
  changes: Listed[];
  blocked: Listed[];
  outcomes: Listed[];
} {
  const { owners } = JSON.parse(result.stdout) as {
    owners: Array<{ result: { changes?: Listed[]; blocked?: Listed[]; outcomes?: Listed[] } }>;
  };
  const held = owners[0]?.result ?? {};
  return {
    changes: held.changes ?? [],
    blocked: held.blocked ?? [],
    outcomes: held.outcomes ?? [],
  };
}

describe('planning, applying and rotating', () => {
  const repository = (): Partial<FakeRepository> => ({
    secrets: [stored('API_TOKEN'), stored('OLD_TOKEN')],
    environments: [{ name: 'production', reviewers: [] }],
  });

  test('plans each change without reading a value', async () => {
    const github = account(POLICY, repository());

    const planned = await run(github, ['plan', '--format', 'json'], {});

    const changes = Object.fromEntries(
      documentOf(planned).changes.map((change) => [change.key, change]),
    );
    const inPlanOrder = (a: { key: string }, b: { key: string }): number =>
      Object.keys(changes).indexOf(a.key) - Object.keys(changes).indexOf(b.key);
    assert.deepEqual(
      Object.values(changes).map(({ key, operation, risk, from, to, valueFrom }) => ({
        key,
        operation,
        risk,
        from,
        to,
        valueFrom,
      })),
      [
        {
          key: 'environments.production.secrets.DATABASE_URL',
          operation: 'create',
          risk: 'sensitive',
          from: null,
          to: 'value from OCTOFORM_SECRET_ONE',
          valueFrom: 'OCTOFORM_SECRET_ONE',
        },
        {
          key: 'actions.secrets.DEPLOY_KEY',
          operation: 'create',
          risk: 'sensitive',
          from: null,
          to: 'value from OCTOFORM_SECRET_ONE',
          valueFrom: 'OCTOFORM_SECRET_ONE',
        },
        {
          key: 'actions.secrets.API_TOKEN',
          operation: 'update',
          risk: 'sensitive',
          from: 'set 2019-01-01T00:00:00Z',
          to: 'value from OCTOFORM_SECRET_TWO',
          valueFrom: 'OCTOFORM_SECRET_TWO',
        },
        {
          key: 'actions.secrets.OLD_TOKEN',
          operation: 'delete',
          risk: 'destructive',
          from: 'set 2019-01-01T00:00:00Z',
          to: null,
          valueFrom: undefined,
        },
      ].sort(inPlanOrder),
    );
    assert.equal(planned.stderr, '');
    assert.deepEqual(planned.writes, []);
    assert.deepEqual(keysAsked(planned), []);
  });

  test('writes boxes GitHub can open, asks for each key once, and converges', async () => {
    const github = account(POLICY, repository());

    const applied = await run(github, ['apply', '--yes', '--allow-destructive']);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.deepEqual(writtenPaths(applied), [
      'DELETE /repos/acme/thing/actions/secrets/OLD_TOKEN',
      'PUT /repos/acme/thing/actions/secrets/API_TOKEN',
      'PUT /repos/acme/thing/actions/secrets/DEPLOY_KEY',
      'PUT /repos/acme/thing/environments/production/secrets/DATABASE_URL',
    ]);
    assert.deepEqual(keysAsked(applied).sort(), [
      '/repos/acme/thing/actions/secrets/public-key',
      '/repos/acme/thing/environments/production/secrets/public-key',
    ]);
    const secrets = thing(github.state()).secrets ?? [];
    assert.deepEqual(secrets.map((secret) => secret.name).sort(), ['API_TOKEN', 'DEPLOY_KEY']);
    const texts = await Promise.all(
      [...secrets, ...environmentSecrets(github.state())].map(
        async (secret) => [secret.name, await opened(secret)] as const,
      ),
    );
    assert.deepEqual(Object.fromEntries(texts), {
      API_TOKEN: OTHER,
      DEPLOY_KEY: VALUE,
      DATABASE_URL: VALUE,
    });

    const again = await run(github, ['plan', '--format', 'json'], {});
    assert.deepEqual(documentOf(again).changes, []);
    assert.equal(again.status, 0, again.stderr);
  });

  test('asks for no key to delete', async () => {
    const github = account(
      'version: 1\nowners: { acme: { defaults: { actions: { secrets: { OLD: { mode: absent } } } } } }\n',
      { secrets: [stored('OLD')] },
    );

    const applied = await run(github, ['apply', '--yes', '--allow-destructive'], {});

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.deepEqual(keysAsked(applied), []);
    assert.deepEqual(thing(github.state()).secrets, []);
  });

  test('reads every page, and compares names without case', async () => {
    const many = Array.from({ length: 120 }, (_, index) => stored(`FILLER_${index}`));
    const github = account(
      'version: 1\nowners: { acme: { defaults: { actions: { secrets: { last: { from_env: OCTOFORM_SECRET_ONE } } } } } }\n',
      { secrets: [...many, stored('LAST')] },
    );

    const planned = await run(github, ['plan', '--format', 'json']);

    assert.deepEqual(documentOf(planned).changes, []);
  });

  test('blocks what it cannot list', async () => {
    const github = account(POLICY, repository());
    github.edit((state) => {
      state.failures['GET /repos/acme/thing/actions/secrets'] = 403;
    });

    const planned = await run(github, ['plan', '--format', 'json']);

    const blocked = documentOf(planned).blocked;
    assert.deepEqual(blocked.map((change) => change.key).sort(), [
      'actions.secrets.API_TOKEN',
      'actions.secrets.DEPLOY_KEY',
      'actions.secrets.OLD_TOKEN',
    ]);
    for (const change of blocked) {
      assert.equal(change.blockedCode, 'read.forbidden');
      assert.equal(change.valueFrom, undefined);
    }
  });

  test('creates the environment first', async () => {
    const github = account(POLICY);

    const applied = await run(github, ['apply', '--yes']);

    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    const paths = applied.writes.map((request) => request.path);
    assert.ok(
      paths.indexOf('/repos/acme/thing/environments/production') <
        paths.indexOf('/repos/acme/thing/environments/production/secrets/DATABASE_URL'),
    );
    const [secret] = environmentSecrets(github.state());
    assert.equal(secret && (await opened(secret)), VALUE);
  });

  test('writes nothing to an environment whose creation failed', async () => {
    const github = account(POLICY);
    github.edit((state) => {
      state.failures['PUT /repos/acme/thing/environments/production'] = 422;
    });

    const applied = await run(github, ['apply', '--yes', '--format', 'json']);

    assert.equal(applied.status, 5, applied.stderr);
    const outcome = documentOf(applied).outcomes.find((change) =>
      change.key.startsWith('environments.production.secrets.'),
    );
    assert.equal(outcome?.outcome, 'blocked');
    assert.equal(outcome?.blockedCode, 'dependency.failed');
    assert.ok(applied.requests.every((request) => !request.path.includes('production/secrets')));
  });

  test('blocks a secret of an environment that cannot be created', async () => {
    const github = account(`
version: 1
owners:
  acme:
    defaults:
      environments:
        - name: production
          team_reviewers: [nobody]
          secrets: { TOKEN: { from_env: OCTOFORM_SECRET_ONE } }
`);

    const planned = await run(github, ['plan', '--format', 'json']);

    const change = documentOf(planned).blocked.find((held) => held.key.includes('.secrets.'));
    assert.equal(change?.blockedCode, 'dependency.blocked');
    assert.equal(change?.valueFrom, undefined);
  });
});

describe('a value that is not in the environment', () => {
  const both = `
version: 1
owners:
  acme:
    defaults:
      actions:
        secrets:
          FIRST: { from_env: OCTOFORM_SECRET_ONE }
          SECOND: { from_env: OCTOFORM_SECRET_TWO }
`;
  const CASES: Array<[string, NodeJS.ProcessEnv, string[]]> = [
    ['missing', { OCTOFORM_SECRET_ONE: VALUE, OCTOFORM_SECRET_TWO: undefined }, ['SECOND']],
    ['empty', { OCTOFORM_SECRET_ONE: VALUE, OCTOFORM_SECRET_TWO: '' }, ['SECOND']],
    [
      'missing for all',
      { OCTOFORM_SECRET_ONE: undefined, OCTOFORM_SECRET_TWO: undefined },
      ['FIRST', 'SECOND'],
    ],
  ];

  for (const [name, env, lacking] of CASES) {
    for (const saved of [false, true]) {
      test(`${name}, for apply${saved ? ' --plan' : ''}`, async () => {
        const github = account(both);
        if (saved) {
          const planned = await run(github, ['plan', '--out', 'plan.json'], {});
          assert.equal(planned.status, 1, planned.stderr);
        }
        const args = saved ? ['apply', '--plan', 'plan.json'] : ['apply'];

        const applied = await run(github, [...args, '--yes', '--format', 'json'], env);

        assert.equal(applied.status, 4, applied.stdout + applied.stderr);
        const held = documentOf(applied);
        assert.deepEqual(
          held.blocked.map((change) => [change.key, change.blockedCode, change.blocked]),
          lacking.map((secret) => {
            const source = `OCTOFORM_SECRET_${secret === 'FIRST' ? 'ONE' : 'TWO'}`;
            return [
              `actions.secrets.${secret}`,
              'secret.unavailable',
              `${source} is not set or is empty`,
            ];
          }),
        );
        assert.equal(applied.writes.length, 2 - lacking.length);
        assert.equal(held.outcomes.length, 2 - lacking.length);
        assert.match(applied.stderr, /is not set or is empty/u);
      });
    }
  }

  test('for all, asks nothing', async () => {
    const github = account(both);

    const applied = await run(github, ['apply'], {});

    assert.equal(applied.status, 4, applied.stdout + applied.stderr);
    assert.doesNotMatch(applied.stdout, /\[y\/N\]/u);
    assert.match(applied.stdout, /actions\.secrets\.FIRST/u);
  });

  for (const foreign of ['GITHUB_TOKEN', 'AWS_SECRET_ACCESS_KEY']) {
    for (const alone of [true, false]) {
      test(`an edited plan naming ${foreign}${alone ? ' alone' : ''} sends nothing`, async () => {
        const github = account(both);
        const env = { ...ENVIRONMENT, AWS_SECRET_ACCESS_KEY: 'not-to-be-sent' };
        const planned = await run(github, ['plan', '--out', 'plan.json'], env);
        assert.equal(planned.status, 1, planned.stderr);
        const file = join(github.dir, 'plan.json');
        const plan = JSON.parse(readFileSync(file, 'utf8')) as {
          owners: Array<{ changes: Array<{ valueFrom: string }> }>;
        };
        const changes = plan.owners[0]?.changes ?? [];
        assert.equal(changes.length, 2);
        if (alone) changes.pop();
        (changes[0] as { valueFrom: string }).valueFrom = foreign;
        writeFileSync(file, JSON.stringify(plan), 'utf8');

        const applied = await run(github, ['apply', '--plan', 'plan.json', '--yes'], env);

        assert.equal(applied.status, alone ? 4 : 2, applied.stdout + applied.stderr);
        assert.deepEqual(applied.writes, []);
        assert.doesNotMatch(applied.stdout + applied.stderr, /not-to-be-sent|fake-token/u);
      });
    }
  }

  test('a saved plan whose valueFrom is not text is not read', async () => {
    const github = account(both);
    await run(github, ['plan', '--out', 'plan.json']);
    const file = join(github.dir, 'plan.json');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('"OCTOFORM_SECRET_ONE"', '{ "name": 1 }'),
      'utf8',
    );

    const applied = await run(github, ['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(applied.status, 2, applied.stdout + applied.stderr);
    assert.deepEqual(applied.writes, []);
  });

  test('is never read from a name without the prefix', () => {
    process.env.NOT_A_SECRET_SOURCE = 'some-value';

    assert.equal(readSecret('NOT_A_SECRET_SOURCE'), undefined);
    assert.equal(redact('some-value'), 'some-value');
  });
});

describe('the configuration', () => {
  const directory = mkdtempSync(join(tmpdir(), 'octoform-secrets-'));
  const load = (yaml: string): unknown => {
    const file = join(directory, 'octoform.yml');
    writeFileSync(file, yaml, 'utf8');
    return loadConfig(file);
  };
  const declaring = (entry: string): string =>
    `owner: acme\ndefaults:\n  actions:\n    secrets:\n      TOKEN: ${entry}\n`;

  const refusal = (yaml: string): string => {
    try {
      load(yaml);
    } catch (error) {
      return (error as Error).message;
    }
    return assert.fail('the configuration was accepted');
  };

  const REFUSED: Array<[string, string, string]> = [
    ['a literal string', 'Pasted-Value-1', 'Pasted-Value-1'],
    ['a literal number', '987654321', '987654321'],
    ['a literal boolean', 'true', 'true'],
    ['a list', '[Pasted-Value-2]', 'Pasted-Value-2'],
    ['a value key', '{ value: Pasted-Value-3 }', 'Pasted-Value-3'],
    ['an unknown key', '{ from_env: OCTOFORM_SECRET_A, Pasted-Value-4: x }', 'Pasted-Value-4'],
    ['a from_env without the prefix', '{ from_env: GITHUB_TOKEN }', 'GITHUB_TOKEN'],
    ['a pasted from_env', '{ from_env: Pasted-Value-5 }', 'Pasted-Value-5'],
    ['a from_env in lower case', '{ from_env: OCTOFORM_SECRET_lower }', 'OCTOFORM_SECRET_lower'],
    ['a pasted date', '{ from_env: OCTOFORM_SECRET_A, updated_since: Pasted-6 }', 'Pasted-6'],
    [
      'a day that does not exist',
      '{ from_env: OCTOFORM_SECRET_A, updated_since: 2026-02-30 }',
      '2026-02-30',
    ],
    [
      'a time without a zone',
      '{ from_env: OCTOFORM_SECRET_A, updated_since: "2020-01-01T10:00:00" }',
      '10:00:00',
    ],
    ['a moment far ahead', '{ from_env: OCTOFORM_SECRET_A, updated_since: 2999-01-01 }', '2999'],
    ['a pasted mode', '{ mode: Pasted-Value-7 }', 'Pasted-Value-7'],
    ['no from_env', '{ updated_since: 2020-01-01 }', '2020-01-01'],
    ['from_env on a removal', '{ mode: absent, from_env: OCTOFORM_SECRET_A }', 'SECRET_A'],
    ['updated_since on a removal', '{ mode: absent, updated_since: 2020-01-01 }', '2020-01-01'],
  ];

  for (const [name, entry, written] of REFUSED) {
    test(`refuses ${name} without repeating it`, () => {
      const message = refusal(declaring(entry));

      assert.match(message, /defaults\.actions\.secrets\.TOKEN/u);
      assert.match(message, /from_env: OCTOFORM_SECRET_NAME/u);
      assert.ok(!message.includes(written), message);
    });
  }

  test('refuses a name GitHub would not take, in the words for a secret', () => {
    const message = refusal(
      'owner: acme\ndefaults: { actions: { secrets: { GITHUB_X: { mode: absent } } } }\n',
    );

    assert.match(message, /is not a secret name/u);
  });

  test('refuses two spellings of one name, in an environment too', () => {
    const message = refusal(
      'owner: acme\ndefaults: { environments: [{ name: e, secrets: { a: { mode: absent }, A: { mode: absent } } }] }\n',
    );

    assert.match(message, /one name/u);
  });

  test('does not quote a line of a file with secrets that is not YAML', () => {
    for (const entry of ['Pasted-Value: oops', '*Pasted-Value', '"Pasted-Value']) {
      const message = refusal(declaring(entry));

      assert.match(message, /is not valid YAML/u);
      assert.ok(!message.includes('Pasted-Value'), message);
    }
  });

  test('accepts both forms of a moment, and a removal', () => {
    for (const entry of [
      '{ from_env: OCTOFORM_SECRET_A_1 }',
      '{ from_env: OCTOFORM_SECRET_A, updated_since: 2024-02-29 }',
      '{ from_env: OCTOFORM_SECRET_A, updated_since: "2024-02-29T23:59:59Z" }',
      '{ mode: absent }',
    ]) {
      assert.doesNotThrow(() => load(declaring(entry)), entry);
    }
  });

  test('merges the secrets of two layers by name, without case', () => {
    const config = load(`
owner: acme
defaults: { actions: { secrets: { a: { from_env: OCTOFORM_SECRET_A }, B: { mode: absent } } } }
repos: { thing: { actions: { secrets: { A: { mode: absent } } } } }
`) as ResolvedConfig;
    const scope = config.owners[0];
    assert.ok(scope);

    const policy = resolvePolicy(scope, REPOSITORY);

    assert.deepEqual(policy.actions?.secrets, {
      A: { mode: 'absent' },
      B: { mode: 'absent' },
    });
  });
});

describe('the library that encrypts', () => {
  const trap = new URL('./support/forbid-sodium.js', import.meta.url).href;
  const env = { ...ENVIRONMENT, NODE_OPTIONS: `--import ${trap}` };
  const variables =
    'version: 1\nowners: { acme: { defaults: { actions: { variables: { A: one } } } } }\n';

  test('is loaded neither by plan nor by an apply without secrets', async () => {
    const planned = await run(account(POLICY), ['plan'], env);
    assert.equal(planned.status, 1, planned.stderr);

    const applied = await run(account(variables), ['apply', '--yes'], env);
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.ok(applied.writes.length > 0);
  });

  test('is what the trap stops when a secret is written', async () => {
    const applied = await run(account(POLICY), ['apply', '--yes'], env);

    assert.equal(applied.status, 5, applied.stdout + applied.stderr);
    assert.match(applied.stdout, /libsodium was loaded/u);
  });
});

describe('a secret and the protection of its environment', () => {
  const BRANCHES = '/repos/acme/thing/environments/production/deployment-branch-policies';
  const APPS = '/repos/acme/thing/environments/production/deployment_protection_rules';
  const SECRET = '/repos/acme/thing/environments/production/secrets';

  const declaring = (protection: string, secrets: string): string => `
version: 1
owners:
  acme:
    defaults:
      environments:
        - name: production
${protection}
          variables: { REGION: eu }
          secrets: ${secrets}
`;
  const GUARDED = `          wait_minutes: 5
          deploy_from: { branches: [main] }
          protection_apps: [gate]`;
  const SETTING = '{ TOKEN: { from_env: OCTOFORM_SECRET_ONE } }';

  const existing = (config: string): Fixture => {
    const github = account(config, {
      environments: [
        {
          name: 'production',
          reviewers: [],
          deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
          secrets: [stored('OLD')],
        },
      ],
    });
    github.edit((state) => Object.assign(state, { apps: { gate: 3 } }));
    return github;
  };

  /** Apply, or save a plan and apply that. */
  async function applied(github: Fixture, saved: boolean): Promise<CliRun> {
    if (saved) {
      /** A plan that holds blocked changes is saved with status 4. */
      const planned = await run(github, ['plan', '--out', 'plan.json']);
      assert.ok([1, 4].includes(planned.status), planned.stderr);
    }
    const args = saved ? ['apply', '--plan', 'plan.json'] : ['apply'];
    return run(github, [...args, '--yes', '--allow-destructive', '--format', 'json']);
  }

  const secretOf = (result: CliRun): Listed | undefined => {
    const { blocked, outcomes } = documentOf(result);
    return [...blocked, ...outcomes].find((change) => change.key.endsWith('.secrets.TOKEN'));
  };

  const protectedOnly = (environment: string, branches: string): string => `
version: 1
owners:
  acme:
    defaults:
      branch_protection: ${branches}
      environments:
        - name: production
          ${environment}
          secrets: ${SETTING}
`;
  const restricted = (): Fixture =>
    account(protectedOnly('', '[{ branch: main, enforce_admins: true }]'), {
      environments: [
        {
          name: 'production',
          reviewers: [],
          deployment_branch_policy: { protected_branches: true, custom_branch_policies: false },
          secrets: [],
        },
      ],
    });
  const PROTECTION = 'PUT /repos/acme/thing/branches/main/protection';

  for (const [what, create] of [
    [
      'declared',
      (): Fixture =>
        account(
          protectedOnly(
            'deploy_from: protected_branches',
            '[{ branch: main, enforce_admins: true }]',
          ),
        ),
    ],
    ['stored', restricted],
  ] as const) {
    test(`waits for the branches when protected branches are ${what}`, async () => {
      const result = await applied(create(), false);

      assert.equal(result.status, 0, result.stdout + result.stderr);
      const sent = result.writes.map(({ method, path }) => `${method} ${path}`);
      assert.ok(sent.indexOf(PROTECTION) >= 0, sent.join());
      assert.ok(sent.indexOf(PROTECTION) < sent.indexOf(`PUT ${SECRET}/TOKEN`), sent.join());
    });
  }

  test('is not set when the protection of a branch fails', async () => {
    const github = restricted();
    github.edit((state) => {
      state.failures[PROTECTION] = 422;
    });

    const result = await applied(github, false);

    assert.equal(secretOf(result)?.blockedCode, 'dependency.failed');
    assert.ok(result.writes.every(({ path }) => path !== `${SECRET}/TOKEN`));
  });

  test('is blocked when the protection of a branch is', async () => {
    const github = account(
      protectedOnly(
        'deploy_from: protected_branches',
        '[{ branch: nothing, enforce_admins: true }]',
      ),
    );

    const result = await applied(github, false);

    const secret = secretOf(result);
    assert.equal(secret?.blockedCode, 'dependency.blocked');
    assert.equal(secret?.blocked, 'it waits for branch_protection.nothing, which is blocked');
    assert.equal(secret?.valueFrom, undefined);
    assert.deepEqual(keysAsked(result), []);
  });

  for (const saved of [false, true]) {
    const how = saved ? 'apply --plan' : 'apply';

    test(`is not set where the reviewers are blocked, by ${how}`, async () => {
      const github = existing(declaring('          team_reviewers: [nobody]', SETTING));

      const result = await applied(github, saved);

      assert.equal(result.status, 4, result.stdout + result.stderr);
      const secret = secretOf(result);
      assert.equal(secret?.blockedCode, 'dependency.blocked');
      assert.equal(
        secret?.blocked,
        'waits for the protection of the environment, which is blocked',
      );
      assert.equal(secret?.valueFrom, undefined);
      assert.deepEqual(writtenPaths(result), [
        'POST /repos/acme/thing/environments/production/variables',
      ]);
      assert.deepEqual(keysAsked(result), []);
    });

    for (const [what, route] of [
      ['a pattern', `POST ${BRANCHES}`],
      ['a protection app', `POST ${APPS}`],
    ] as const) {
      test(`is not set when ${what} is refused, by ${how}`, async () => {
        const github = existing(declaring(GUARDED, SETTING));
        github.edit((state) => {
          state.failures[route] = 422;
        });

        const result = await applied(github, saved);

        assert.equal(result.status, 5, result.stdout + result.stderr);
        const secret = secretOf(result);
        assert.equal(secret?.outcome, 'blocked');
        assert.equal(secret?.blockedCode, 'dependency.failed');
        assert.ok(result.requests.every((request) => !request.path.startsWith(`${SECRET}/`)));
      });
    }

    test(`is set after all of its protection, by ${how}`, async () => {
      const github = existing(declaring(GUARDED, SETTING));

      const result = await applied(github, saved);

      assert.equal(result.status, 0, result.stdout + result.stderr);
      const sent = result.writes.map((request) => request.path);
      const secret = sent.indexOf(`${SECRET}/TOKEN`);
      for (const path of ['/repos/acme/thing/environments/production', BRANCHES, APPS]) {
        assert.ok(sent.includes(path) && sent.indexOf(path) < secret, sent.join('\n'));
      }
      assert.equal(secret, sent.length - 1);
      assert.equal(keysAsked(result).length, 1);
    });

    test(`is deleted whatever becomes of the protection, by ${how}`, async () => {
      for (const [protection, route] of [
        ['          team_reviewers: [nobody]', undefined],
        [GUARDED, `POST ${BRANCHES}`],
      ] as const) {
        const github = existing(declaring(protection, '{ OLD: { mode: absent } }'));
        if (route !== undefined) {
          github.edit((state) => {
            state.failures[route] = 422;
          });
        }

        const result = await applied(github, saved);

        assert.ok(
          writtenPaths(result).includes(`DELETE ${SECRET}/OLD`),
          result.stdout + result.stderr,
        );
      }
    });
  }

  test('carries what it waits for in the saved plan', async () => {
    const github = existing(declaring(GUARDED, SETTING));
    await run(github, ['plan', '--out', 'plan.json']);
    const plan = JSON.parse(readFileSync(join(github.dir, 'plan.json'), 'utf8')) as {
      owners: Array<{ changes: Array<{ key: string; prerequisites: string[] }> }>;
    };

    const secret = plan.owners[0]?.changes.find((change) => change.key.endsWith('.secrets.TOKEN'));

    assert.deepEqual(secret?.prerequisites, [
      'acme/thing#environments.production',
      'acme/thing#environments.production.branches.main',
      'acme/thing#environments.production.protection_apps.gate',
    ]);
  });
});

describe('a repository that is archived in the run a value is missing', () => {
  const config = `
version: 1
owners:
  acme:
    repos:
      thing:
        repo: { archived: true }
        actions:
          secrets:
            TOKEN: { from_env: OCTOFORM_SECRET_ONE }
`;

  for (const saved of [false, true]) {
    test(`is not archived, by apply${saved ? ' --plan' : ''}`, async () => {
      const github = account(config);
      if (saved) await run(github, ['plan', '--out', 'plan.json']);

      const result = await run(
        github,
        ['apply', ...(saved ? ['--plan', 'plan.json'] : []), '--yes', '--format', 'json'],
        { OCTOFORM_SECRET_ONE: undefined },
      );

      assert.equal(result.status, 4, result.stdout + result.stderr);
      const [archived] = documentOf(result).outcomes;
      assert.deepEqual(
        [archived?.key, archived?.outcome, archived?.blockedCode],
        ['repo.archived', 'blocked', 'dependency.failed'],
      );
      assert.deepEqual(result.writes, []);
    });
  }
});
