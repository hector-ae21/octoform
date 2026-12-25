/** Declaring, planning and applying the security settings of an organization. */

import { applyOrganizationSecurity } from '../src/resources/organization-security/apply.js';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeConfiguration, FakeOwner, FakeState } from './support/fake-github.js';

const BASE = '/orgs/acme/code-security/configurations';
const KEY = 'organization.security.configurations.';

const policy = (security: string): string =>
  `version: 1\nowners:\n  acme:\n    organization:\n      security: ${security}\n`;

const configurations = (...entries: string[]): string =>
  `{ configurations: [${entries.join(', ')}] }`;

const repo = { settings: {}, properties: {}, rulesets: [] };

function account(security: string, owner: Partial<FakeOwner> = {}): Fixture {
  return fixture(policy(security), {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { one: { ...repo }, two: { ...repo }, three: { ...repo } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      ...owner,
    },
  });
}

const stored = (
  id: number,
  name: string,
  over: Partial<FakeConfiguration> = {},
): FakeConfiguration => ({
  id,
  name,
  target_type: 'organization',
  held: { enforcement: 'enforced', dependency_graph: 'enabled' },
  ...over,
});

const run = (github: Fixture, args: string[]): Promise<CliRun> => github.run(args, '', { env: {} });

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  risk: string;
  blockedCode?: string;
  warningCode?: string;
  warning?: string;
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

const rated = ({ changes }: Document): unknown[] => changes.map(({ key, risk }) => [key, risk]);

const codes = ({ blocked }: Document): unknown[] =>
  blocked.map(({ key, blockedCode }) => [key, blockedCode]);

const outcomes = async (github: Fixture): Promise<unknown[]> =>
  documentOf(await apply(github, '--format', 'json')).outcomes.map(
    ({ key, outcome, blockedCode }) => [key, outcome, blockedCode],
  );

const writes = (result: CliRun): unknown[] =>
  result.writes.map((request) => [request.method, request.path]);

const held = (state: FakeState): FakeConfiguration[] =>
  state.owners.acme?.securityConfigurations ?? [];

const attachedTo = (github: Fixture): unknown =>
  held(github.state()).map(({ name, attached }) => [name, Object.keys(attached ?? {}).sort()]);

describe('security configurations', () => {
  test('one is created, made the default and attached, in that order', async () => {
    const github = account(
      configurations(
        '{ name: Baseline, description: Everything, settings: { dependency_graph: enabled }, ' +
          'enforcement: unenforced, default_for: all, repositories: [one] }',
      ),
    );
    assert.deepEqual(rated(await planned(github)), [
      [`${KEY}Baseline`, 'sensitive'],
      [`${KEY}Baseline.default_for`, 'sensitive'],
      [`${KEY}Baseline.repositories`, 'sensitive'],
    ]);
    const result = await applied(github);
    const id = held(github.state())[0]?.id;
    assert.deepEqual(writes(result), [
      ['POST', BASE],
      ['PUT', `${BASE}/${String(id)}/defaults`],
      ['POST', `${BASE}/${String(id)}/attach`],
    ]);
    assert.deepEqual(result.writes[0]?.body, {
      name: 'Baseline',
      description: 'Everything',
      dependency_graph: 'enabled',
      enforcement: 'unenforced',
    });
    const { enforcement, description, dependency_graph } = held(github.state())[0]?.held ?? {};
    assert.deepEqual(
      [enforcement, description, dependency_graph],
      ['unenforced', 'Everything', 'enabled'],
    );
    assert.equal(held(github.state())[0]?.default_for, 'all');
    await converged(github);
  });

  test('a setting that turns a paid product on is a cost', async () => {
    const github = account(
      configurations('{ name: Paid, settings: { advanced_security: enabled } }'),
    );
    assert.deepEqual(rated(await planned(github)), [[`${KEY}Paid`, 'cost']]);
  });

  test('a rename and every difference are sent in one request', async () => {
    const github = account(
      configurations(
        '{ name: Baseline, rename_from: [Old], enforcement: unenforced, ' +
          'settings: { dependency_graph: disabled, code_scanning_options: { allow_advanced: true } } }',
      ),
      {
        securityConfigurations: [
          stored(5, 'Old', {
            held: {
              enforcement: 'enforced',
              dependency_graph: 'enabled',
              code_scanning_options: null,
            },
          }),
        ],
      },
    );
    const result = await applied(github);
    assert.deepEqual(
      result.writes.map(({ method, path, body }) => [method, path, body]),
      [
        [
          'PATCH',
          `${BASE}/5`,
          {
            name: 'Baseline',
            dependency_graph: 'disabled',
            code_scanning_options: { allow_advanced: true },
            enforcement: 'unenforced',
          },
        ],
      ],
    );
    await converged(github);
  });

  test('a setting GitHub does not answer with is never assumed', async () => {
    const github = account(
      configurations('{ name: Baseline, settings: { dependabot_alerts: enabled } }'),
      { securityConfigurations: [stored(5, 'Baseline')] },
    );
    assert.deepEqual(codes(await planned(github)), [
      [`${KEY}Baseline.dependabot_alerts`, 'read.incomplete'],
    ]);
  });

  test('a product the plan leaves out of the answer is blocked as such', async () => {
    const github = account(
      configurations(
        '{ name: Baseline, settings: { code_security: enabled, secret_protection: disabled } }',
      ),
      { securityConfigurations: [stored(5, 'Baseline')] },
    );
    const { blocked } = await planned(github);
    assert.deepEqual(
      blocked.map(({ blockedCode }) => blockedCode),
      ['unsupported.plan', 'unsupported.plan'],
    );
    assert.match(
      (await run(github, ['plan'])).stdout,
      /code_security is only available on an unbundled Advanced Security plan/,
    );
  });

  test('a product refused when creating is blocked, not failed', async () => {
    const github = account(configurations('{ name: A, settings: { code_security: enabled } }'));
    assert.deepEqual(await outcomes(github), [[`${KEY}A`, 'blocked', 'unsupported.plan']]);
  });

  test('a product refused when updating is blocked, not failed', async () => {
    const github = account(
      configurations('{ name: A, settings: { dependency_graph: disabled } }'),
      {
        securityConfigurations: [stored(5, 'A')],
      },
    );
    github.edit((state) => {
      state.failures[`PATCH ${BASE}/5`] = 400;
      state.messages = {
        [`PATCH ${BASE}/5`]:
          'code_security or secret_protection options are only available on an unbundled Advanced Security plan.',
      };
    });
    assert.deepEqual(await outcomes(github), [
      [`${KEY}A.dependency_graph`, 'blocked', 'unsupported.plan'],
    ]);
  });

  test('a GitHub Advanced Security setting without the product fails with its text', async () => {
    const github = account(
      configurations('{ name: A, settings: { code_scanning_delegated_alert_dismissal: not_set } }'),
    );
    const document = documentOf(await apply(github, '--format', 'json'));
    assert.equal(document.outcomes[0]?.outcome, 'failed');
    assert.match(JSON.stringify(document.outcomes[0]), /GitHub advanced security must be enabled/);
  });

  test('moving repositories warns with their number and detaches the unlisted', async () => {
    const github = account(configurations('{ name: New, repositories: [one, two] }'), {
      securityConfigurations: [
        stored(5, 'New', { attached: { three: 'attached' } }),
        stored(6, 'Other', { attached: { one: 'enforced', two: 'attached' } }),
      ],
    });
    const [change] = (await planned(github)).changes;
    assert.equal(change?.warningCode, 'security-configuration.moves');
    assert.match(change?.warning ?? '', /^2 repositories move/);
    await applied(github);
    assert.deepEqual(attachedTo(github), [
      ['New', ['one', 'two']],
      ['Other', []],
    ]);
    await converged(github);
  });

  test('an attachment in progress is left alone and a failed one is sent again', async () => {
    const github = account(configurations('{ name: A, repositories: [one, two, three] }'), {
      securityConfigurations: [
        stored(5, 'A', { attached: { one: 'attaching', two: 'updating', three: 'failed' } }),
      ],
    });
    const result = await applied(github);
    assert.equal(result.writes.length, 1);
    assert.equal(
      (result.writes[0]?.body as { selected_repository_ids: number[] }).selected_repository_ids
        .length,
      1,
    );
  });

  test('two configurations can exchange repositories', async () => {
    const github = account(
      configurations('{ name: A, repositories: [two] }', '{ name: B, repositories: [one] }'),
      {
        securityConfigurations: [
          stored(5, 'A', { attached: { one: 'attached' } }),
          stored(6, 'B', { attached: { two: 'attached' } }),
        ],
      },
    );
    await applied(github);
    assert.deepEqual(attachedTo(github), [
      ['A', ['two']],
      ['B', ['one']],
    ]);
    await converged(github);
  });

  test('a change that only loses repositories fails with the one that takes them', async () => {
    const github = account(
      configurations('{ name: A, repositories: [] }', '{ name: B, repositories: [one] }'),
      {
        securityConfigurations: [stored(5, 'A', { attached: { one: 'attached' } }), stored(6, 'B')],
      },
    );
    github.edit((state) => {
      state.failures[`POST ${BASE}/6/attach`] = 500;
    });
    assert.deepEqual(await outcomes(github), [
      [`${KEY}B.repositories`, 'failed', undefined],
      [`${KEY}A.repositories`, 'blocked', 'dependency.failed'],
    ]);
  });

  test('none clears a default before another takes it', async () => {
    const github = account(
      configurations('{ name: A, default_for: all }', '{ name: B, default_for: none }'),
      {
        securityConfigurations: [stored(5, 'A'), stored(6, 'B', { default_for: 'public' })],
      },
    );
    const result = await applied(github);
    assert.deepEqual(writes(result), [
      ['PUT', `${BASE}/6/defaults`],
      ['PUT', `${BASE}/5/defaults`],
    ]);
    await converged(github);
  });

  test('a removal is destructive and comes after what replaces it', async () => {
    const github = account(
      configurations('{ name: Old, mode: absent }', '{ name: New, repositories: [one] }'),
      { securityConfigurations: [stored(5, 'Old', { attached: { one: 'attached' } })] },
    );
    assert.deepEqual(rated(await planned(github)).at(-1), [`${KEY}Old`, 'destructive']);
    const result = await applied(github);
    assert.deepEqual(result.writes.at(-1)?.method, 'DELETE');
    assert.equal(result.writes.at(-1)?.path, `${BASE}/5`);
    await converged(github);
  });

  test('the recommended one of GitHub takes a default and repositories, nothing else', async () => {
    const github = account(
      configurations(
        '{ name: Recommended, settings: { dependency_graph: disabled }, default_for: all, ' +
          'repositories: [one] }',
      ),
      { securityConfigurations: [stored(5, 'Recommended', { target_type: 'global' })] },
    );
    const document = await planned(github);
    assert.deepEqual(codes(document), [
      [`${KEY}Recommended.dependency_graph`, 'unsupported.enforced'],
    ]);
    assert.equal(document.changes.length, 2);
  });

  test('nothing is written to one of the enterprise', async () => {
    const github = account(
      configurations(
        '{ name: Ours, settings: { dependency_graph: disabled }, default_for: all, ' +
          'repositories: [one] }',
        '{ name: Gone, mode: absent }',
      ),
      {
        securityConfigurations: [
          stored(5, 'Ours', { target_type: 'enterprise' }),
          stored(6, 'Gone', { target_type: 'enterprise' }),
        ],
      },
    );
    const document = await planned(github);
    assert.deepEqual(document.changes, []);
    assert.deepEqual(codes(document), [
      [`${KEY}Ours.dependency_graph`, 'unsupported.enforced'],
      [`${KEY}Ours.default_for`, 'unsupported.enforced'],
      [`${KEY}Ours.repositories`, 'unsupported.enforced'],
      [`${KEY}Gone`, 'unsupported.enforced'],
    ]);
  });
});

describe('immutable releases', () => {
  const declared =
    '{ immutable_releases: { enforced_repositories: selected, repositories: [one] } }';

  test('the policy and the list are set in one request', async () => {
    const github = account(declared);
    const result = await applied(github);
    assert.deepEqual(
      result.writes.map(({ method, path, body }) => [method, path, body]),
      [
        [
          'PUT',
          '/orgs/acme/settings/immutable-releases',
          { enforced_repositories: 'selected', selected_repository_ids: [11000] },
        ],
      ],
    );
    await converged(github);
  });

  test('a policy that cannot be read blocks', async () => {
    const github = account(declared);
    github.edit((state) => {
      state.failures['GET /orgs/acme/settings/immutable-releases'] = 403;
    });
    const document = await planned(github);
    assert.deepEqual(document.changes, []);
    assert.equal(document.blocked.length, 2);
  });
});

describe('push protection patterns', () => {
  const patterns = () => ({
    pattern_config_version: 'v1',
    provider_pattern_overrides: [{ token_type: 'github_token', setting: 'not-set' }],
    custom_pattern_overrides: [
      { token_type: 'cp_1', custom_pattern_version: 'c1', setting: 'disabled' },
    ],
  });

  test('the version read just before is sent', async () => {
    const github = account(
      '{ push_protection_patterns: { github_token: enabled, cp_1: enabled } }',
      {
        patterns: patterns(),
      },
    );
    const result = await applied(github);
    assert.deepEqual(
      result.writes.map(({ body }) => body),
      [
        {
          pattern_config_version: 'v1',
          provider_pattern_settings: [
            { token_type: 'github_token', push_protection_setting: 'enabled' },
          ],
          custom_pattern_settings: [
            {
              token_type: 'cp_1',
              custom_pattern_version: 'c1',
              push_protection_setting: 'enabled',
            },
          ],
        },
      ],
    );
    await converged(github);
  });

  test('a conflict is blocked, and an unknown pattern or value is refused', async () => {
    const github = account('{ push_protection_patterns: { github_token: enabled } }', {
      patterns: patterns(),
    });
    github.edit((state) => {
      state.failures['PATCH /orgs/acme/secret-scanning/pattern-configurations'] = 409;
    });
    assert.deepEqual(await outcomes(github), [
      ['organization.security.push_protection_patterns.github_token', 'blocked', 'conflict.state'],
    ]);
    const other = account('{ push_protection_patterns: { nothing: enabled, cp_1: not-set } }', {
      patterns: patterns(),
    });
    assert.deepEqual(codes(await planned(other)), [
      ['organization.security.push_protection_patterns.nothing', 'reference.not-found'],
      ['organization.security.push_protection_patterns.cp_1', 'unsupported.value'],
    ]);
  });
});

describe('what a configuration refuses at load', () => {
  const load = (security: string): void => {
    const path = join(mkdtempSync(join(tmpdir(), 'octoform-')), 'octoform.yml');
    writeFileSync(path, policy(security), 'utf8');
    loadConfig(path);
  };
  const refused: Array<[string, string, RegExp]> = [
    [
      'two defaults for the same repositories',
      configurations('{ name: A, default_for: all }', '{ name: B, default_for: public }'),
      /Only one can be the default/,
    ],
    [
      'a repository in two configurations',
      configurations('{ name: A, repositories: [one] }', '{ name: B, repositories: [One] }'),
      /A repository has only one/,
    ],
    [
      'the same name twice',
      configurations('{ name: A }', '{ name: a }'),
      /organization\.security\.configurations/,
    ],
    [
      'a removal with more',
      configurations('{ name: A, mode: absent, default_for: all }'),
      /absent/,
    ],
    [
      'reviewers by id',
      configurations('{ name: A, settings: { secret_scanning_delegated_bypass_options: {} } }'),
      /secret_scanning_delegated_bypass_options/,
    ],
    [
      'a list without the selected policy',
      '{ immutable_releases: { enforced_repositories: all, repositories: [one] } }',
      /enforced_repositories: selected/,
    ],
  ];
  for (const [what, security, message] of refused) {
    test(what, () => {
      assert.throws(() => {
        load(security);
      }, message);
    });
  }
});

describe('a saved plan of security settings', () => {
  test('is applied as reviewed', async () => {
    const github = account(configurations('{ name: A, repositories: [one] }'));
    await run(github, ['plan', '--out', 'plan.json']);
    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes']);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    await converged(github);
  });
});

describe('the reach of a configuration that costs', () => {
  const paid = (over: Partial<FakeConfiguration> = {}): FakeConfiguration =>
    stored(5, 'A', { held: { advanced_security: 'enabled' }, ...over });

  for (const [what, declared, existing, risk] of [
    ['a stored product', '', paid(), 'cost'],
    [
      'a declared product',
      'settings: { advanced_security: enabled }, ',
      stored(5, 'A', { held: { advanced_security: 'disabled' } }),
      'cost',
    ],
    ['the recommended one', '', paid({ target_type: 'global' }), 'cost'],
    ['no product', '', stored(5, 'A'), 'sensitive'],
  ] as const) {
    test(`attaching and making a default counts ${what}`, async () => {
      const github = account(
        configurations(`{ name: A, ${declared}default_for: all, repositories: [one] }`),
        { securityConfigurations: [existing] },
      );
      const reach = rated(await planned(github)).filter((entry) =>
        /default_for|repositories/.test(String(entry)),
      );
      assert.deepEqual(reach, [
        [`${KEY}A.default_for`, risk],
        [`${KEY}A.repositories`, risk],
      ]);
    });
  }

  test('taking it away costs nothing', async () => {
    const github = account(configurations('{ name: A, default_for: none, repositories: [] }'), {
      securityConfigurations: [paid({ default_for: 'all', attached: { one: 'attached' } })],
    });
    assert.deepEqual(rated(await planned(github)), [
      [`${KEY}A.default_for`, 'sensitive'],
      [`${KEY}A.repositories`, 'sensitive'],
    ]);
  });
});

describe('a removal whose replacement cannot be put in place', () => {
  const declared = (repository: string): string =>
    configurations(`{ name: New, repositories: [${repository}] }`, '{ name: Old, mode: absent }');
  const existing = {
    securityConfigurations: [stored(5, 'Old', { attached: { one: 'attached' } })],
  };

  test('is blocked when a change of the replacement is', async () => {
    const github = account(declared('nothing'), existing);
    const { changes, blocked } = await planned(github);
    assert.deepEqual(codes({ changes, blocked, outcomes: [] }), [
      [`${KEY}New.repositories`, 'reference.not-found'],
      [`${KEY}Old`, 'dependency.blocked'],
    ]);
    assert.match(
      (await run(github, ['plan'])).stdout,
      /it waits for organization\.security\.configurations\.New\.repositories, which is blocked/,
    );
    assert.ok((await apply(github)).writes.every(({ method }) => method !== 'DELETE'));
  });

  test('is not sent when a change of the replacement fails', async () => {
    const github = account(declared('one'), existing);
    github.edit((state) => {
      state.failures[`POST ${BASE}`] = 500;
    });
    assert.deepEqual((await outcomes(github)).at(-1), [
      `${KEY}Old`,
      'blocked',
      'dependency.failed',
    ]);
  });
});

describe('narrowing immutable releases without a list', () => {
  test('is blocked when the list cannot be written', async () => {
    const github = account(
      '{ immutable_releases: { enforced_repositories: selected, repositories: [nothing] } }',
      { immutableReleases: { enforced_repositories: 'all' } },
    );
    const { changes, blocked } = await planned(github);
    assert.deepEqual(changes, []);
    assert.deepEqual(codes({ changes, blocked, outcomes: [] }), [
      ['organization.security.immutable_releases.enforced_repositories', 'dependency.blocked'],
      ['organization.security.immutable_releases.repositories', 'reference.not-found'],
    ]);
  });
});

describe('detaching more repositories than one request takes', () => {
  const detach = Array.from({ length: 600 }, (_unused, index) => index + 1);
  const change = {
    id: 'detach',
    key: `${KEY}A.repositories`,
    payload: { kind: 'attach', id: 5, name: 'A', attach: [], detach },
  } as unknown as Parameters<typeof applyOrganizationSecurity>[1][number];

  const send = async (refusedAt?: number) => {
    const sent: number[][] = [];
    const octokit = {
      request: async (_route: string, params: { selected_repository_ids: number[] }) => {
        if (sent.length === refusedAt) throw Object.assign(new Error('refused'), { status: 422 });
        sent.push(params.selected_repository_ids);
        return { data: {} };
      },
    } as unknown as Parameters<typeof applyOrganizationSecurity>[0]['octokit'];
    const [result] = await applyOrganizationSecurity({ octokit, owner: 'acme' }, [change]);
    return { sent, result };
  };

  test('sends them by 250', async () => {
    const { sent, result } = await send();

    assert.deepEqual(
      sent.map((ids) => ids.length),
      [250, 250, 100],
    );
    assert.deepEqual(sent.flat(), detach);
    assert.equal(result?.outcome, 'applied');
  });

  test('fails when one request does, saying how far it got', async () => {
    const { sent, result } = await send(1);

    assert.equal(sent.length, 1);
    assert.equal(result?.outcome, 'failed');
    assert.match(JSON.stringify(result), /250 of 600 repositories were detached/);
  });
});
