/** Declaring, planning and applying the GitHub Pages site of a repository. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeRepository, FakeSite, FakeState } from './support/fake-github.js';

const SITE = '/repos/acme/thing/pages';

const policy = (pages: string, more = ''): string =>
  `version: 1\nowners:\n  acme:\n    repos:\n      thing: { pages: ${pages}${more} }\n`;

const site = (over: Partial<FakeSite> = {}): FakeSite => ({
  build_type: 'workflow',
  cname: null,
  https_enforced: false,
  ...over,
});

const branchSite = (over: Partial<FakeSite> = {}): FakeSite =>
  site({ build_type: 'legacy', source: { branch: 'gh-pages', path: '/' }, ...over });

function account(config: string, repo: Partial<FakeRepository> = {}): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], ...repo } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

const run = (github: Fixture, args: string[]): Promise<CliRun> => github.run(args, '', { env: {} });

const stored = (state: FakeState): FakeSite | undefined => state.owners.acme?.repos.thing?.pages;

const written = (result: CliRun): unknown[] =>
  result.writes.map((request) => [request.method, request.path, request.body]);

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  operation: string;
  risk: string;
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

const shown = ({ key, operation, risk, from, to }: Listed): unknown[] => [
  key,
  operation,
  risk,
  from,
  to,
];

const outcomes = async (github: Fixture): Promise<unknown[]> =>
  documentOf(await apply(github, '--format', 'json')).outcomes.map(
    ({ key, outcome, blockedCode }) => [key, outcome, blockedCode],
  );

describe('creating a site', () => {
  test('is made first, and the domain and HTTPS after it, one request each', async () => {
    const github = account(
      policy('{ build: workflow, domain: docs.example.com, https_enforced: false }'),
    );

    assert.deepEqual((await planned(github)).changes.map(shown), [
      ['pages', 'create', 'sensitive', null, 'built by a workflow'],
      ['pages.domain', 'update', 'sensitive', null, 'docs.example.com'],
      ['pages.https_enforced', 'update', 'sensitive', null, false],
    ]);

    assert.deepEqual(written(await applied(github)), [
      ['POST', SITE, { build_type: 'workflow' }],
      ['PUT', SITE, { cname: 'docs.example.com' }],
      ['PUT', SITE, { https_enforced: false }],
    ]);
    await converged(github);
  });

  test('from a branch sends the branch and the path', async () => {
    const github = account(policy('{ build: branch, source: { branch: gh-pages } }'));

    assert.deepEqual(written(await applied(github)), [
      ['POST', SITE, { build_type: 'legacy', source: { branch: 'gh-pages', path: '/' } }],
    ]);
    await converged(github);
  });

  test('needs build', async () => {
    const github = account(policy('{ domain: docs.example.com, https_enforced: true }'));

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(
      blocked.map(({ key, blockedCode }) => [key, blockedCode]),
      [
        ['pages', 'declaration.missing'],
        ['pages.domain', 'dependency.blocked'],
        ['pages.https_enforced', 'dependency.blocked'],
      ],
    );
  });

  test('warns that the site of a private repository may be public', async () => {
    for (const [visibility, code] of [
      ['public', undefined],
      ['private', 'pages.may-be-public'],
      ['internal', 'pages.may-be-public'],
    ] as const) {
      const github = account(policy('{ build: workflow }'), { settings: { visibility } });
      assert.equal((await planned(github)).changes[0]?.warningCode, code, visibility);
    }
  });

  test('that fails blocks the rest', async () => {
    const github = account(policy('{ build: workflow, domain: docs.example.com }'));
    github.edit((state) => {
      state.failures[`POST ${SITE}`] = 422;
    });

    assert.deepEqual(await outcomes(github), [
      ['pages', 'failed', undefined],
      ['pages.domain', 'blocked', 'dependency.failed'],
    ]);
  });

  test('waits for the branch the same run creates', async () => {
    const github = account(
      policy('{ build: branch, source: { branch: docs } }', ', ensure_branches: [docs]'),
    );
    github.edit((state) => {
      state.failures['POST /repos/acme/thing/git/refs'] = 422;
    });

    assert.deepEqual((await outcomes(github)).slice(-1), [
      ['pages', 'blocked', 'dependency.failed'],
    ]);
    assert.equal(stored(github.state()), undefined);
  });
});

describe('changing a site', () => {
  test('to a branch sends build and source together', async () => {
    const github = account(policy('{ build: branch, source: { branch: main, path: /docs } }'), {
      pages: site(),
    });

    assert.deepEqual((await planned(github)).changes.map(shown), [
      ['pages.build', 'update', 'sensitive', 'workflow', 'branch'],
      ['pages.source', 'update', 'sensitive', null, 'main /docs'],
    ]);
    assert.deepEqual(written(await applied(github)), [
      ['PUT', SITE, { build_type: 'legacy', source: { branch: 'main', path: '/docs' } }],
    ]);
    await converged(github);
  });

  test('to a branch sends the declared source even when it is the stored one', async () => {
    const github = account(policy('{ build: branch, source: { branch: gh-pages } }'), {
      pages: branchSite({ build_type: 'workflow' }),
    });

    assert.deepEqual(written(await applied(github)), [
      ['PUT', SITE, { build_type: 'legacy', source: { branch: 'gh-pages', path: '/' } }],
    ]);
  });

  test('sends only what differs', async () => {
    const cases: Array<[string, FakeSite, unknown]> = [
      [
        '{ build: branch, source: { branch: gh-pages, path: /docs } }',
        branchSite(),
        { source: { branch: 'gh-pages', path: '/docs' } },
      ],
      ['{ build: workflow }', branchSite(), { build_type: 'workflow' }],
      [
        '{ domain: new.example.com }',
        site({ cname: 'old.example.com' }),
        { cname: 'new.example.com' },
      ],
      ["{ domain: '' }", site({ cname: 'old.example.com' }), { cname: null }],
      ['{ https_enforced: true }', site(), { https_enforced: true }],
    ];

    for (const [declared, held, body] of cases) {
      const github = account(policy(declared), { pages: held });
      assert.deepEqual(written(await applied(github)), [['PUT', SITE, body]], declared);
      await converged(github);
    }
  });

  test('compares the domain without case, and leaves what is not declared', async () => {
    for (const declared of [
      '{ domain: Docs.Example.com }',
      "{ domain: '' }",
      '{ build: workflow }',
    ]) {
      const cname = declared.includes('Docs') ? 'docs.example.com' : null;
      await converged(account(policy(declared), { pages: site({ cname }) }));
    }
  });

  test('rates removing the domain as sensitive', async () => {
    const github = account(policy("{ domain: '' }"), { pages: site({ cname: 'a.example.com' }) });

    assert.deepEqual((await planned(github)).changes.map(shown), [
      ['pages.domain', 'update', 'sensitive', 'a.example.com', null],
    ]);
  });

  test('warns about HTTPS for a domain without a certificate', async () => {
    const certificate = { state: 'approved' };
    const cases: Array<[string, FakeSite, string | undefined]> = [
      ['', site({ cname: 'a.example.com' }), 'pages.no-certificate'],
      [
        '',
        site({ cname: 'a.example.com', https_certificate: { state: 'new' } }),
        'pages.no-certificate',
      ],
      ['', site({ cname: 'a.example.com', https_certificate: certificate }), undefined],
      [
        ', domain: b.example.com',
        site({ cname: 'a.example.com', https_certificate: certificate }),
        'pages.no-certificate',
      ],
      ['', site(), undefined],
    ];

    for (const [more, held, code] of cases) {
      const github = account(policy(`{ https_enforced: true${more} }`), { pages: held });
      const change = (await planned(github)).changes.find(
        ({ key }) => key === 'pages.https_enforced',
      );
      assert.equal(change?.warningCode, code, `${more} ${JSON.stringify(held)}`);
    }
  });

  test('blocks HTTPS until the certificate of a new domain exists, and keeps the domain', async () => {
    const github = account(policy('{ domain: docs.example.com, https_enforced: true }'), {
      pages: site(),
    });

    const result = await apply(github, '--format', 'json');
    const [domain, https] = documentOf(result).outcomes;

    assert.equal(domain?.outcome, 'applied');
    assert.deepEqual([https?.outcome, https?.blockedCode], ['blocked', 'conflict.state']);
    assert.match(https?.error ?? '', /run again later/);
    assert.equal(stored(github.state())?.cname, 'docs.example.com');
  });

  test('reports a refused HTTPS as failed when a certificate is ready', async () => {
    const github = account(policy('{ https_enforced: true }'), {
      pages: site({ cname: 'a.example.com', https_certificate: { state: 'approved' } }),
    });
    github.edit((state) => {
      state.failures[`PUT ${SITE}`] = 422;
    });

    assert.deepEqual(await outcomes(github), [['pages.https_enforced', 'failed', undefined]]);
  });

  test('does not enforce HTTPS when the domain was not set', async () => {
    const github = account(policy('{ domain: docs.example.com, https_enforced: true }'), {
      pages: site(),
    });
    github.edit((state) => {
      state.failures[`PUT ${SITE}`] = 422;
    });

    assert.deepEqual(await outcomes(github), [
      ['pages.domain', 'failed', undefined],
      ['pages.https_enforced', 'blocked', 'dependency.failed'],
    ]);
  });

  test('is applied from a saved plan', async () => {
    const github = account(policy('{ build: branch, source: { branch: main } }'), {
      pages: site(),
    });
    await run(github, ['plan', '--out', 'plan.json']);

    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(stored(github.state())?.build_type, 'legacy');
  });
});

describe('removing a site', () => {
  test('is destructive, and nothing to do without one', async () => {
    const github = account(policy('{ mode: absent }'), { pages: branchSite() });

    assert.deepEqual((await planned(github)).changes.map(shown), [
      ['pages', 'delete', 'destructive', 'built from gh-pages /', null],
    ]);
    assert.deepEqual(written(await applied(github)), [['DELETE', SITE, undefined]]);
    await converged(github);
  });
});

describe('reading a site', () => {
  test('takes a 404 for no site only when the repository says it has none', async () => {
    for (const declared of ['{ build: workflow }', '{ mode: absent }']) {
      const github = account(policy(declared), { pagesHidden: true });

      const { changes, blocked } = await planned(github);

      assert.deepEqual(changes, [], declared);
      assert.deepEqual(
        blocked.map(({ blockedCode }) => blockedCode?.startsWith('read.')),
        [true],
        declared,
      );
    }
    await converged(account(policy('{ mode: absent }')));
  });
});

describe('the pages configuration', () => {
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
    `version: 1\nowners:\n  acme:\n    defaults: { pages: ${defaults} }\n    repos:\n      thing: { pages: ${repo} }\n`;

  test('refuses what cannot hold', () => {
    const cases: Array<[string, RegExp]> = [
      [policy('{ build: branch }'), /without "pages.source.branch"/],
      [policy('{ build: branch, source: { path: /docs } }'), /without "pages.source.branch"/],
      [policy('{ source: { branch: main } }'), /"pages.build" unset/],
      [policy('{ build: workflow, source: { branch: main } }'), /"pages.build" workflow/],
      [
        layers('{ build: branch, source: { branch: main } }', '{ build: workflow }'),
        /"pages.build" workflow/,
      ],
      [policy('{ mode: absent, build: workflow }'), /with other keys/],
      [layers('{ https_enforced: true }', '{ mode: absent }'), /with other keys/],
      [policy('{ build: branch, source: { branch: main, path: /site } }'), /not one of/],
      [policy("{ build: branch, source: { branch: '' } }"), /"branch" written as text/],
    ];
    for (const domain of [
      'https://a.example.com',
      'a.example.com/x',
      'a.example.com:443',
      'localhost',
      '-a.example.com',
    ]) {
      cases.push([policy(`{ domain: '${domain}' }`), /"domain" that is a host name/]);
    }

    for (const [config, expected] of cases) assert.match(refusal(config), expected, config);
  });

  test('lets a narrower layer clear the source', () => {
    assert.equal(
      refusal(
        layers('{ build: branch, source: { branch: main } }', '{ build: workflow, source: null }'),
      ),
      '',
    );
    assert.equal(
      refusal(layers('{ https_enforced: true }', '{ mode: absent, https_enforced: null }')),
      '',
    );
  });
});
