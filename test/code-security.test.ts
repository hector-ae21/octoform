/** Declaring, planning and applying the options of `security`. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository, FakeState } from './support/fake-github.js';

const REPO = '/repos/acme/thing';
const SETUP = `${REPO}/code-scanning/default-setup`;

const TOGGLES = [
  'advanced_security',
  'code_security',
  'secret_scanning_non_provider_patterns',
  'secret_scanning_ai_detection',
  'secret_scanning_delegated_alert_dismissal',
  'secret_scanning_delegated_bypass',
];

const policy = (security: string): string =>
  `version: 1\nowners:\n  acme:\n    repos:\n      thing: { security: ${security} }\n`;

const analysis = (status: Record<string, boolean>, more: Record<string, unknown> = {}) => ({
  settings: {
    security_and_analysis: {
      ...Object.fromEntries(
        Object.entries(status).map(([name, on]) => [name, { status: on ? 'enabled' : 'disabled' }]),
      ),
      ...more,
    },
  },
});

const bypass = (reviewers?: unknown[], on = true): Partial<FakeRepository> =>
  analysis(
    { secret_scanning_delegated_bypass: on },
    reviewers ? { secret_scanning_delegated_bypass_options: { reviewers } } : {},
  );

const configured = (over: Record<string, unknown> = {}): Partial<FakeRepository> => ({
  codeScanning: true,
  codeScanningOptions: {
    languages: ['actions', 'python'],
    query_suite: 'extended',
    threat_model: 'remote_and_local',
    runner_type: 'standard',
    ...over,
  },
});

function account(
  config: string,
  repo: Partial<FakeRepository> = {},
  owner: Partial<FakeOwner> = {},
): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], ...repo } },
      properties: {},
      rulesets: [],
      teams: { security: { id: 31, name: 'security', members: {} } },
      roles: [{ id: 41, name: 'security_manager', users: [], teams: [] }],
      ...owner,
    },
  });
}

const run = (github: Fixture, args: string[]): Promise<CliRun> => github.run(args, '', { env: {} });

const repository = (state: FakeState): FakeRepository | undefined => state.owners.acme?.repos.thing;

const written = (result: CliRun): unknown[] =>
  result.writes.map((request) => [request.method, request.path, request.body]);

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  risk: string;
  blockedCode?: string;
  warningCode?: string;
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

describe('the toggles of security_and_analysis', () => {
  for (const name of TOGGLES) {
    test(`${name} is turned on and off, and never assumed off`, async () => {
      for (const on of [true, false]) {
        const github = account(policy(`{ ${name}: ${on} }`), analysis({ [name]: !on }));
        const result = await applied(github);
        assert.deepEqual(written(result), [
          [
            'PATCH',
            REPO,
            { security_and_analysis: { [name]: { status: on ? 'enabled' : 'disabled' } } },
          ],
        ]);
        await converged(github);
      }
      const missing = await planned(account(policy(`{ ${name}: true }`), analysis({})));
      assert.deepEqual(missing.changes, []);
      assert.deepEqual(codes(missing), [[`security.${name}`, 'read.incomplete']]);
    });
  }

  test('are rated by what they cost and what they remove', async () => {
    const off = Object.fromEntries(TOGGLES.map((name) => [name, false]));
    const on = Object.fromEntries(TOGGLES.map((name) => [name, true]));
    const declared = (value: boolean): string =>
      policy(
        `{ ${TOGGLES.slice(1)
          .map((name) => `${name}: ${value}`)
          .join(', ')} }`,
      );

    for (const [visibility, cost] of [
      ['private', 'cost'],
      ['internal', 'cost'],
      ['public', 'normal'],
    ]) {
      const repo = analysis(off);
      const github = account(declared(true), {
        settings: { ...repo.settings, visibility },
      });
      assert.deepEqual(
        (await planned(github)).changes.map(({ risk }) => risk),
        [cost, 'normal', 'normal', 'normal', 'normal'],
        visibility,
      );
    }
    assert.deepEqual(
      (await planned(account(declared(false), analysis(on)))).changes.map(({ risk }) => risk),
      ['sensitive', 'sensitive', 'sensitive', 'sensitive', 'sensitive'],
    );
  });

  test('are sent with the products first, whatever the order declared', async () => {
    const github = account(
      policy(
        '{ secret_scanning_delegated_bypass: true, secret_scanning: true, code_security: true }',
      ),
      analysis({
        code_security: false,
        secret_scanning: false,
        secret_scanning_delegated_bypass: false,
      }),
    );

    const [request] = (await applied(github)).writes;

    assert.deepEqual(
      Object.keys((request?.body as { security_and_analysis: object }).security_and_analysis),
      ['code_security', 'secret_scanning', 'secret_scanning_delegated_bypass'],
    );
  });

  test('says when the product is not available', async () => {
    const github = account(policy('{ code_security: true }'), analysis({ code_security: false }));
    github.edit((state) => {
      state.failures[`PATCH ${REPO}`] = 403;
      state.messages = { [`PATCH ${REPO}`]: 'Code Security is not available for this repository' };
    });

    assert.deepEqual(await outcomes(github), [
      ['security.code_security', 'blocked', 'unsupported.plan'],
    ]);
  });
});

describe('the code scanning options', () => {
  const ALL =
    '{ code_scanning_default_setup: true, code_scanning: { languages: [python, actions], query_suite: default, threat_model: remote, runner: { type: labeled, label: scan } } }';

  test('go in one request with the state', async () => {
    const github = account(policy(ALL), { codeScanning: false });

    const result = await applied(github);

    assert.deepEqual(written(result), [
      [
        'PATCH',
        SETUP,
        {
          state: 'configured',
          languages: ['python', 'actions'],
          query_suite: 'default',
          threat_model: 'remote',
          runner_type: 'labeled',
          runner_label: 'scan',
        },
      ],
    ]);
    await converged(github);
  });

  test('send only what differs, comparing languages as a set', async () => {
    const github = account(
      policy('{ code_scanning: { languages: [python, actions], query_suite: default } }'),
      configured(),
    );

    const plan = await planned(github);
    assert.deepEqual(rated(plan), [['security.code_scanning.query_suite', 'sensitive']]);

    assert.deepEqual(written(await applied(github)), [
      ['PATCH', SETUP, { state: 'configured', query_suite: 'default' }],
    ]);
    await converged(github);
  });

  test('call analyzing less sensitive', async () => {
    const cases: Array<[string, string]> = [
      ['languages: [actions]', 'sensitive'],
      ['languages: [actions, python, ruby]', 'normal'],
      ['threat_model: remote', 'sensitive'],
      ['runner: { type: labeled, label: scan }', 'normal'],
    ];
    for (const [declared, risk] of cases) {
      const github = account(policy(`{ code_scanning: { ${declared} } }`), configured());
      assert.deepEqual(
        (await planned(github)).changes.map((change) => change.risk),
        [risk],
        declared,
      );
    }
  });

  test('clear the label when the runner becomes standard', async () => {
    const github = account(
      policy('{ code_scanning: { runner: { type: standard } } }'),
      configured({ runner_type: 'labeled', runner_label: 'scan' }),
    );

    assert.deepEqual(written(await applied(github)), [
      ['PATCH', SETUP, { state: 'configured', runner_type: 'standard', runner_label: null }],
    ]);
    await converged(github);
  });

  test('need the setup declared or stored on', async () => {
    const declared = policy('{ code_scanning: { query_suite: extended } }');

    assert.deepEqual(codes(await planned(account(declared, { codeScanning: false }))), [
      ['security.code_scanning.query_suite', 'declaration.missing'],
    ]);
  });

  test('are blocked, never guessed, when the answer leaves one out', async () => {
    const github = account(policy('{ code_scanning: { threat_model: remote } }'), {
      codeScanning: true,
      codeScanningOptions: {},
    });

    assert.deepEqual(codes(await planned(github)), [
      ['security.code_scanning.threat_model', 'read.incomplete'],
    ]);
  });

  test('report a setup already running, and a missing product', async () => {
    for (const [status, message, code] of [
      [409, 'busy', 'conflict.state'],
      [403, 'Advanced Security must be enabled', 'unsupported.plan'],
    ] as const) {
      const github = account(policy('{ code_scanning: { query_suite: default } }'), configured());
      github.edit((state) => {
        state.failures[`PATCH ${SETUP}`] = status;
        state.messages = { [`PATCH ${SETUP}`]: message };
      });
      assert.deepEqual(await outcomes(github), [
        ['security.code_scanning.query_suite', 'blocked', code],
      ]);
    }
  });
});

describe('the bypass reviewers', () => {
  const DECLARED =
    '{ secret_scanning_delegated_bypass: true, secret_scanning_bypass_reviewers: [{ team: security }, { role: security_manager, mode: exempt }] }';
  const REVIEWERS = [
    { reviewer_id: 31, reviewer_type: 'TEAM', mode: 'ALWAYS' },
    { reviewer_id: 41, reviewer_type: 'ROLE', mode: 'EXEMPT' },
  ];

  test('go with the toggle in one request, by their ids', async () => {
    const github = account(policy(DECLARED), bypass(undefined, false));

    const result = await applied(github);

    assert.deepEqual(written(result), [
      [
        'PATCH',
        REPO,
        {
          security_and_analysis: {
            secret_scanning_delegated_bypass: { status: 'enabled' },
            secret_scanning_delegated_bypass_options: { reviewers: REVIEWERS },
          },
        },
      ],
    ]);
    await converged(github);
  });

  test('are a complete list, rated by whether anyone gains a bypass', async () => {
    const stored = [...REVIEWERS].reverse();
    await converged(account(policy(DECLARED), bypass(stored)));

    for (const [declared, risk] of [
      ['[]', 'normal'],
      ['[{ team: security }]', 'normal'],
      ['[{ team: security, mode: exempt }, { role: security_manager, mode: exempt }]', 'sensitive'],
    ] as const) {
      const github = account(
        policy(`{ secret_scanning_bypass_reviewers: ${declared} }`),
        bypass(stored),
      );
      assert.deepEqual(
        rated(await planned(github)),
        [['security.secret_scanning_bypass_reviewers', risk]],
        declared,
      );
      await applied(github);
      await converged(github);
    }
  });

  test('are blocked when one does not exist, or nobody can say', async () => {
    const key = 'security.secret_scanning_bypass_reviewers';
    const cases: Array<[string, Partial<FakeRepository>, Partial<FakeOwner>, string]> = [
      ['[{ team: nobody }]', bypass([]), {}, 'reference.not-found'],
      ['[{ role: nobody }]', bypass([]), {}, 'reference.not-found'],
      ['[{ team: security }]', bypass(undefined), {}, 'read.incomplete'],
      ['[{ team: security }]', bypass([], false), {}, 'declaration.missing'],
      ['[{ team: security }]', bypass([]), { kind: 'user' }, 'unsupported.owner-kind'],
    ];

    for (const [declared, repo, owner, code] of cases) {
      const github = account(
        policy(`{ secret_scanning_bypass_reviewers: ${declared} }`),
        repo,
        owner,
      );
      assert.deepEqual(codes(await planned(github)), [[key, code]], `${declared} ${code}`);
    }
  });

  test('are applied from a saved plan', async () => {
    const github = account(policy(DECLARED), bypass([]));
    await run(github, ['plan', '--out', 'plan.json']);

    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    const stored = repository(github.state())?.settings.security_and_analysis as Record<
      string,
      { reviewers?: unknown }
    >;
    assert.deepEqual(stored.secret_scanning_delegated_bypass_options?.reviewers, REVIEWERS);
  });
});

describe('the security configuration', () => {
  const refusal = (config: string): string => {
    const file = join(mkdtempSync(join(tmpdir(), 'octoform-')), 'octoform.yml');
    writeFileSync(file, config);
    try {
      loadConfig(file);
    } catch (error) {
      return (error as Error).message;
    }
    return '';
  };
  const layers = (defaults: string, repo: string): string =>
    `version: 1\nowners:\n  acme:\n    defaults: { security: ${defaults} }\n    repos:\n      thing: { security: ${repo} }\n`;

  test('refuses what cannot hold', () => {
    const cases: Array<[string, RegExp]> = [
      [
        policy('{ code_scanning_default_setup: false, code_scanning: { query_suite: default } }'),
        /code_scanning_default_setup: false/,
      ],
      [
        layers(
          '{ code_scanning: { query_suite: default } }',
          '{ code_scanning_default_setup: false }',
        ),
        /code_scanning_default_setup: false/,
      ],
      [policy('{ advanced_security: true, code_security: true }'), /one or the other/],
      [layers('{ advanced_security: false }', '{ code_security: true }'), /one or the other/],
      [
        policy('{ secret_scanning_delegated_bypass: false, secret_scanning_bypass_reviewers: [] }'),
        /delegated_bypass: false/,
      ],
      [policy('{ code_scanning: { runner: { type: labeled } } }'), /needs a "label"/],
      [policy('{ code_scanning: { runner: { type: standard, label: a } } }'), /only with/],
      [policy('{ code_scanning: { runner: { label: a } } }'), /needs a "type"/],
      [policy('{ code_scanning: { languages: [] } }'), /"languages"/],
      [policy('{ code_scanning: { languages: [cobol] } }'), /"languages"/],
      [
        policy('{ code_scanning: { languages: [go, go] } }'),
        /twice|more than once|duplicate|declares both/i,
      ],
      [policy('{ secret_scanning_bypass_reviewers: [{ mode: always }] }'), /one of the two/],
      [policy('{ secret_scanning_bypass_reviewers: [{ team: a, role: b }] }'), /one of the two/],
      [
        policy('{ secret_scanning_bypass_reviewers: [{ team: a }, { team: A }] }'),
        /twice|more than once|duplicate|declares both/i,
      ],
    ];

    for (const [config, expected] of cases) assert.match(refusal(config), expected, config);
  });

  test('lets a narrower layer clear or replace what it inherits', () => {
    for (const config of [
      layers('{ advanced_security: true }', '{ advanced_security: null, code_security: true }'),
      layers(
        '{ code_scanning: { runner: { type: labeled, label: a } } }',
        '{ code_scanning: { runner: { type: standard } } }',
      ),
    ]) {
      assert.equal(refusal(config), '', config);
    }
  });
});

describe('what GitHub accepts and does not do', () => {
  const unoffered = 'secret_scanning_non_provider_patterns';

  test('a field answered as it was is blocked, and the others stay applied', async () => {
    const github = account(policy(`{ secret_scanning: true, ${unoffered}: true }`), {
      ...analysis({ secret_scanning: false, [unoffered]: false }),
      unofferedAnalysis: [unoffered],
    });

    const document = documentOf(await apply(github, '--format', 'json'));

    assert.deepEqual(
      document.outcomes.map(({ key, outcome, blockedCode }) => [key, outcome, blockedCode]),
      [
        ['security.secret_scanning', 'applied', undefined],
        [`security.${unoffered}`, 'blocked', 'unsupported.plan'],
      ],
    );
  });

  test('a field the answer leaves out is not judged', async () => {
    const github = account(policy(`{ ${unoffered}: true }`), {
      ...analysis({ [unoffered]: false }),
      unofferedAnalysis: [unoffered],
      unansweredAnalysis: true,
    });

    assert.deepEqual(await outcomes(github), [[`security.${unoffered}`, 'applied', undefined]]);
  });

  test('reviewers answered as they were are blocked', async () => {
    const github = account(
      policy(
        '{ secret_scanning_delegated_bypass: true, secret_scanning_bypass_reviewers: [{ team: security }] }',
      ),
      { ...bypass([]), unofferedAnalysis: ['secret_scanning_delegated_bypass_options'] },
    );

    assert.deepEqual(await outcomes(github), [
      ['security.secret_scanning_bypass_reviewers', 'blocked', 'unsupported.plan'],
    ]);
  });
});

describe('the languages of the default setup', () => {
  const declared = policy('{ code_scanning: { languages: [javascript-typescript] } }');

  test('are read under the name GitHub analyzes them as', async () => {
    const github = account(declared, configured({ languages: ['javascript-typescript'] }));

    await converged(github);
  });

  test('are not known while the first analysis runs', async () => {
    const github = account(declared, { ...configured(), firstAnalysisPending: true });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(codes({ changes, blocked, outcomes: [] }), [
      ['security.code_scanning.languages', 'read.incomplete'],
    ]);
    assert.match(
      (await run(github, ['plan'])).stdout,
      /GitHub lists the languages when the first analysis ends/,
    );
  });
});

describe('a product when a repository stops being public', () => {
  const leaving = (security: string): string =>
    `version: 1\nowners:\n  acme:\n    repos:\n      thing: { repo: { visibility: private }, security: ${security} }\n`;
  const visibilityRisk = async (github: Fixture): Promise<unknown> =>
    (await planned(github)).changes.find(({ key }) => key === 'repo.visibility')?.risk;

  for (const [what, config, stored, risk] of [
    ['a stored code_security', leaving('{}'), { code_security: true }, 'cost'],
    ['a stored advanced_security', leaving('{}'), { advanced_security: true }, 'cost'],
    ['a declared one', leaving('{ code_security: true }'), { code_security: false }, 'cost'],
    ['none', leaving('{}'), { code_security: false }, 'sensitive'],
  ] as const) {
    test(`with ${what} makes the change ${risk}`, async () => {
      assert.equal(await visibilityRisk(account(config, analysis(stored))), risk);
    });
  }
});
