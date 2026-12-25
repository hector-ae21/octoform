/** Declaring, planning and applying the Dependabot settings of repositories and organizations. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeSecret, FakeState } from './support/fake-github.js';
import { opened } from './support/secret-keys.js';

const VALUE = 'dependabot-secret-value';
const ENVIRONMENT = { OCTOFORM_SECRET_REGISTRY: VALUE };
const OLD_DATE = '2019-01-01T00:00:00Z';
const ACCESS = '/orgs/acme/dependabot/repository-access';
const SECRETS = '/orgs/acme/dependabot/secrets';

const organizationPolicy = (dependabot: string): string =>
  `version: 1\nowners:\n  acme:\n    organization:\n      dependabot: ${dependabot}\n`;

const repositoryPolicy = (secrets: string): string =>
  `version: 1\nowners:\n  acme:\n    defaults:\n      dependabot:\n        secrets: ${secrets}\n`;

const stored = (name: string): FakeSecret => ({
  name,
  updated_at: OLD_DATE,
  encrypted_value: 'untouched',
  key_id: 'old',
});

const names = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `repo-${index}`);

const idOf = (index: number): number => 11_000 + index;

function account(
  config: string,
  over: Partial<FakeOwner> = {},
  repositories: string[] = ['api', 'web'],
  repository: { dependabotSecrets?: FakeSecret[] } = {},
): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: Object.fromEntries(
        repositories.map((name) => [
          name,
          {
            /** A public one cannot be selected for Dependabot. */
            settings: { visibility: 'private' },
            properties: {},
            rulesets: [],
            ...structuredClone(repository),
          },
        ]),
      ),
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

const written = (result: CliRun): string[] =>
  result.writes.map((request) => `${request.method} ${request.path}`);

const bodyOf = (result: CliRun): Record<string, unknown> =>
  (result.writes[0]?.body ?? {}) as Record<string, unknown>;

const accessOf = (state: FakeState): FakeOwner['dependabotAccess'] =>
  state.owners.acme?.dependabotAccess;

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

async function applied(github: Fixture): Promise<CliRun> {
  const result = await run(github, ['apply', '--yes', '--allow-destructive']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function converged(github: Fixture): Promise<void> {
  assert.deepEqual(await planned(github), { changes: [], blocked: [] });
}

describe('the Dependabot secrets of a repository', () => {
  for (const kind of ['org', 'user'] as const) {
    test(`are created, rotated and removed for ${kind === 'org' ? 'an organization' : 'a personal account'}`, async () => {
      const github = account(
        repositoryPolicy(
          '{ FRESH: { from_env: OCTOFORM_SECRET_REGISTRY }, STALE: { from_env: OCTOFORM_SECRET_REGISTRY, updated_since: 2020-06-01 }, GONE: { mode: absent } }',
        ),
        { kind },
        ['api'],
        { dependabotSecrets: [stored('STALE'), stored('GONE'), stored('OTHER')] },
      );

      const result = await applied(github);

      assert.deepEqual(written(result), [
        'PUT /repos/acme/api/dependabot/secrets/FRESH',
        'PUT /repos/acme/api/dependabot/secrets/STALE',
        'DELETE /repos/acme/api/dependabot/secrets/GONE',
      ]);
      const secrets = github.state().owners.acme?.repos.api?.dependabotSecrets ?? [];
      assert.deepEqual(secrets.map((secret) => secret.name).sort(), ['FRESH', 'OTHER', 'STALE']);
      const fresh = secrets.find((secret) => secret.name === 'FRESH');
      assert.equal(fresh && (await opened(fresh)), VALUE);
      await converged(github);
    });
  }
});

describe('the Dependabot secrets of an organization', () => {
  test('are sent with the narrowed list in one request', async () => {
    const github = account(
      organizationPolicy(
        '{ secrets: { TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY, updated_since: 2020-06-01, visibility: selected, repositories: [api] } } }',
      ),
      {
        dependabotSecrets: [
          { ...stored('TOKEN'), visibility: 'selected', repositories: [idOf(0), idOf(1)] },
        ],
      },
    );

    const result = await applied(github);

    assert.deepEqual(written(result), [`PUT ${SECRETS}/TOKEN`]);
    assert.deepEqual(bodyOf(result).selected_repository_ids, [idOf(0)]);
    await converged(github);
  });

  test('send the value again to change the visibility', async () => {
    const github = account(
      organizationPolicy(
        '{ secrets: { TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY, visibility: private } } }',
      ),
      { dependabotSecrets: [{ ...stored('TOKEN'), visibility: 'all' }] },
    );

    const [change] = (await planned(github)).changes;
    assert.equal(change?.valueFrom, 'OCTOFORM_SECRET_REGISTRY');
    await applied(github);

    assert.equal(github.state().owners.acme?.dependabotSecrets?.[0]?.visibility, 'private');
    await converged(github);
  });
});

describe('the default level of Dependabot', () => {
  test('is set where there is none', async () => {
    const github = account(organizationPolicy('{ default_level: internal }'));

    assert.deepEqual((await planned(github)).changes, [
      {
        ...(await planned(github)).changes[0],
        key: 'organization.dependabot.default_level',
        operation: 'create',
        risk: 'sensitive',
        from: null,
        to: 'internal',
      },
    ]);
    const result = await applied(github);

    assert.deepEqual(written(result), [`PUT ${ACCESS}/default-level`]);
    assert.equal(accessOf(github.state())?.default_level, 'internal');
    await converged(github);
  });
});

describe('the repositories Dependabot may read', () => {
  test('refuses a public repository, and sends nothing for the list', async () => {
    const github = account(organizationPolicy('{ repositories: [api, web] }'), {
      dependabotAccess: { default_level: 'public', repositories: [] },
    });
    github.edit((state) => {
      const web = state.owners.acme?.repos.web;
      if (web) web.settings.visibility = 'public';
    });

    const result = await run(github, ['plan', '--format', 'json']);
    const { owners } = JSON.parse(result.stdout) as {
      owners: Array<{ result: { changes: unknown[]; blocked: Array<Record<string, unknown>> } }>;
    };

    assert.deepEqual(owners[0]?.result.changes, []);
    assert.deepEqual(
      owners[0]?.result.blocked.map(({ key, blockedCode, blocked }) => [key, blockedCode, blocked]),
      [
        [
          'organization.dependabot.repositories',
          'unsupported.visibility',
          'Dependabot can already read public repositories, so leave out "web"',
        ],
      ],
    );
    assert.deepEqual((await run(github, ['apply', '--yes'])).writes, []);
  });

  const all = names(130);
  const listing = (repositories: string[], level = 'public'): Fixture =>
    account(
      organizationPolicy(`{ default_level: ${level}, repositories: [${repositories.join(', ')}] }`),
      {
        dependabotAccess: {
          default_level: 'public',
          repositories: all.slice(0, 120).map((_, index) => idOf(index)),
        },
      },
      all,
    );

  test('reads every page and adds and removes in one request', async () => {
    const github = listing([...all.slice(1, 120), 'repo-125']);

    const [change] = (await planned(github)).changes;
    assert.equal(change?.key, 'organization.dependabot.repositories');
    assert.equal(change.risk, 'sensitive');
    assert.equal((change.from as string[]).length, 120);
    assert.equal((change.to as string[]).length, 120);

    const result = await applied(github);

    assert.ok(result.requests.some((request) => request.query?.includes('page=2')));
    assert.deepEqual(written(result), [`PATCH ${ACCESS}`]);
    assert.deepEqual(bodyOf(result), {
      repository_ids_to_add: [idOf(125)],
      repository_ids_to_remove: [idOf(0)],
    });
    await converged(github);
  });

  test('keeps the level of a listing of several pages, and writes nothing that matches', async () => {
    const github = listing(all.slice(0, 120));

    await converged(github);
    assert.deepEqual((await applied(github)).writes, []);
  });

  for (const count of [100, 101]) {
    test(`reads ${count} of them without a link to follow`, async () => {
      const github = account(
        organizationPolicy(`{ repositories: [${all.slice(0, count).join(', ')}] }`),
        {
          dependabotAccess: {
            repositories: all.slice(0, count).map((_, index) => idOf(index)),
          },
        },
        all,
      );

      const result = await run(github, ['plan', '--format', 'json']);

      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(
        result.requests
          .filter((request) => request.path === ACCESS)
          .map((request) => new URLSearchParams(request.query).get('page')),
        ['1', '2'],
      );
    });
  }

  test('blocks the list when the page number is ignored', async () => {
    const github = listing(all.slice(0, 120));
    github.edit((state) => {
      const access = state.owners.acme?.dependabotAccess;
      if (access) access.ignoresPage = true;
    });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(
      blocked.map(({ key, blockedCode }) => [key, blockedCode]),
      [
        ['organization.dependabot.default_level', 'read.failed'],
        ['organization.dependabot.repositories', 'read.failed'],
      ],
    );
  });

  test('are all removed by an empty list', async () => {
    const github = listing([]);

    const result = await applied(github);

    assert.equal((bodyOf(result).repository_ids_to_remove as number[]).length, 120);
    assert.deepEqual(accessOf(github.state())?.repositories, []);
    await converged(github);
  });

  test('are applied from a saved plan, which is refused once they move', async () => {
    const github = listing(all.slice(1, 120));
    await run(github, ['plan', '--out', 'plan.json'], {});
    github.edit((state) => {
      const access = state.owners.acme?.dependabotAccess;
      if (access) access.repositories = [idOf(0)];
    });

    const refused = await run(github, ['apply', '--plan', 'plan.json', '--yes']);
    assert.equal(refused.status, 2, refused.stdout + refused.stderr);
    assert.deepEqual(refused.writes, []);

    await run(github, ['plan', '--out', 'plan.json'], {});
    const result = await run(github, ['apply', '--plan', 'plan.json', '--yes']);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(written(result), [`PATCH ${ACCESS}`]);
    await converged(github);
  });

  test('block a name that matches no repository', async () => {
    const github = listing(['nowhere']);

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.equal(blocked[0]?.blockedCode, 'reference.not-found');
  });

  test('block what a failed read serves', async () => {
    const github = listing(['repo-1'], 'internal');
    github.edit((state) => {
      state.failures[`GET ${ACCESS}`] = 403;
    });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.deepEqual(
      blocked.map(({ key, blockedCode }) => [key, blockedCode]),
      [
        ['organization.dependabot.default_level', 'read.forbidden'],
        ['organization.dependabot.repositories', 'read.forbidden'],
      ],
    );
  });

  test('do not exist on a personal account', async () => {
    const github = account(organizationPolicy('{ default_level: internal, repositories: [] }'), {
      kind: 'user',
    });

    const { changes, blocked } = await planned(github);

    assert.deepEqual(changes, []);
    assert.ok(blocked.length > 0);
    assert.ok(blocked.every((change) => change.blockedCode === 'unsupported.owner-kind'));
  });
});

describe('Dependabot in the configuration', () => {
  const load = (dependabot: string): unknown => {
    const file = join(mkdtempSync(join(tmpdir(), 'octoform-config-')), 'octoform.yml');
    writeFileSync(file, organizationPolicy(dependabot));
    return loadConfig(file);
  };
  const CASES: Array<[string, string, RegExp]> = [
    ['another default level', '{ default_level: private }', /default_level/u],
    ['a repository twice', '{ repositories: [api, API] }', /dependabot\.repositories/u],
    ['a repository with its owner', '{ repositories: [acme/api] }', /without their owner/u],
    [
      'selected without a list',
      '{ secrets: { TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY, visibility: selected } } }',
      /without "repositories"/u,
    ],
    [
      'a list for all',
      '{ secrets: { TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY, visibility: all, repositories: [api] } } }',
      /organization\.dependabot" has "secrets\.TOKEN/u,
    ],
  ];

  for (const [name, declaration, expected] of CASES) {
    test(`refuses ${name}`, () => {
      assert.throws(() => load(declaration), expected);
    });
  }
});

describe('a repository name that moved', () => {
  test('is not resolved to where GitHub sends it', async () => {
    const github = account(organizationPolicy('{ repositories: [old, API] }'), {
      redirects: { old: 'other/api' },
      dependabotAccess: { default_level: 'public', repositories: [] },
    });

    const result = await run(github, ['plan', '--format', 'json']);
    const { owners } = JSON.parse(result.stdout) as {
      owners: Array<{ result: { changes: unknown[]; blocked: Array<Record<string, unknown>> } }>;
    };

    assert.deepEqual(owners[0]?.result.changes, []);
    assert.deepEqual(
      owners[0]?.result.blocked.map(({ blockedCode, blocked }) => [blockedCode, blocked]),
      [['reference.not-found', '"old" is now "other/api"']],
    );
  });
});
