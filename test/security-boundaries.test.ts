/**
 * What someone who writes the configuration, or holds a saved plan, must not be
 * able to make the job that applies it do.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import { verifyPlanArtifact } from '../src/config/plan-artifact.js';
import { loadConfig } from '../src/config/resolve.js';
import { planOrganization } from '../src/core/organization.js';
import { withPrerequisites } from '../src/core/dependencies.js';
import { planRepo } from '../src/core/plan.js';
import { capability } from '../src/github/capabilities.js';
import { observeResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import { createClient } from '../src/transports/rest.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';
import { REPOSITORY, stubClient } from './support/resource-stubs.js';
import type { Change, PlanArtifact, PolicySet, RepoDetail } from '../src/types/index.js';

const root = mkdtempSync(join(tmpdir(), 'octoform-boundaries-'));
after(() => rmSync(root, { recursive: true, force: true }));

const fresh = (): string => mkdtempSync(join(root, 'case-'));

function write(dir: string, name: string, content: string): string {
  const path = join(dir, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
  return path;
}

/** A directory link, which a junction gives on Windows without any right. */
function linked(t: TestContext, target: string, path: string): boolean {
  try {
    symlinkSync(target, path, 'junction');
    return true;
  } catch {
    t.skip('a directory link cannot be created here');
    return false;
  }
}

const seeding = (dir: string, from: string): string =>
  write(
    dir,
    'octoform.yml',
    `owner: acme\ndefaults:\n  files:\n    - { path: NOTICE, from: ${from} }\n`,
  );

describe('seed files', () => {
  test('a link leading outside the configuration folder is refused', (t) => {
    const outside = fresh();
    write(outside, 'key', 'secret');
    const dir = fresh();
    if (!linked(t, outside, join(dir, 'seeds'))) return;

    assert.throws(() => loadConfig(seeding(dir, 'seeds/key')), /resolves outside/);
  });

  for (const [block, declared] of [
    ['a repository', 'owner: acme\nrepos:\n  x: { files: [FILE] }'],
    ['a type', 'owner: acme\ntypes:\n  site: { files: [FILE] }'],
    ['a named policy', 'owner: acme\npolicies:\n  base: { files: [FILE] }'],
    ['one of several owners', 'version: 1\nowners:\n  acme: { defaults: { files: [FILE] } }'],
  ] as const) {
    test(`the source of a file declared for ${block} is confined too`, () => {
      const file = '{ path: NOTICE, from: ../outside }';
      const path = write(fresh(), 'octoform.yml', `${declared.replace('FILE', file)}\n`);

      assert.throws(() => loadConfig(path), /resolves outside/);
    });
  }

  test('a source inside .git is refused, also through a link', (t) => {
    const dir = fresh();
    write(dir, '.git/config', 'token');
    assert.throws(() => loadConfig(seeding(dir, '.git/config')), /inside a \.git folder/);
    if (!linked(t, join(dir, '.git'), join(dir, 'seeds'))) return;
    assert.throws(() => loadConfig(seeding(dir, 'seeds/config')), /inside a \.git folder/);
  });

  test('a folder is not a seed file', () => {
    const dir = fresh();
    mkdirSync(join(dir, 'seeds'));
    assert.throws(() => loadConfig(seeding(dir, 'seeds')), /is not a regular file/);
  });

  test('a link staying inside the folder is followed when the configuration loads', (t) => {
    const dir = fresh();
    write(dir, 'real/seed.txt', 'seeded');
    if (!linked(t, join(dir, 'real'), join(dir, 'seeds'))) return;

    const config = loadConfig(seeding(dir, 'seeds/seed.txt'));
    assert.match(config.owners[0]?.defaults?.files?.[0]?.from ?? '', /real.seed\.txt$/);
  });

  test('a folder swapped for a link is not read, to plan or to send', async (t) => {
    const outside = fresh();
    write(outside, 'seed.txt', 'seeded');
    const dir = fresh();
    write(dir, 'seeds/seed.txt', 'seeded');
    const config = loadConfig(seeding(dir, 'seeds/seed.txt'));
    const policy = config.owners[0]?.defaults as PolicySet;
    const { octokit, calls } = stubClient({ 'GET /repos/{owner}/{repo}/contents/{path}': null });
    const read = async (): Promise<Record<string, unknown>> =>
      (await observeResources(RESOURCES, 'repository', policy, {
        octokit,
        owner: 'acme',
        repo: REPOSITORY,
        account: { login: async () => 'admin' },
      } as never)) ?? {};
    const planned = planRepo('acme', { ...REPOSITORY, structure: await read() }, policy, {
      rulesetCapability: capability('supported', 'public', 'resource-state'),
      ownerKind: 'org',
    });

    assert.equal(planned[0]?.blocked, undefined);

    rmSync(join(dir, 'seeds'), { recursive: true });
    if (!linked(t, outside, join(dir, 'seeds'))) return;

    assert.equal((await read()).seedFiles, undefined);
    const adapter = RESOURCES.scopes.repository.find(({ id }) => id === 'files');
    const [outcome] =
      (await adapter?.apply(
        { octokit, owner: 'acme', repo: 'thing', renamed: () => {} },
        planned,
      )) ?? [];
    assert.equal(outcome?.outcome, 'failed');
    assert.match(outcome?.error ?? '', /cannot read local file/);
    assert.equal(
      calls.some(({ route }) => route.startsWith('PUT ')),
      false,
    );
  });
});

describe('imports', () => {
  const importing = (dir: string, name: string): string =>
    write(dir, 'octoform.yml', `owner: acme\nimports: [${name}]\n`);

  test('a file that is not named as a configuration is not read', () => {
    const dir = fresh();
    write(dir, '.env', 'TOKEN: [unclosed-secret');
    assert.throws(
      () => loadConfig(importing(dir, '.env')),
      (error: Error) =>
        /is not a \.yml, \.yaml or \.json file/.test(error.message) &&
        !error.message.includes('unclosed-secret'),
    );
  });

  test('the extension is read without case', () => {
    const dir = fresh();
    write(dir, 'preset.YML', 'defaults: { features: { wiki: false } }\n');
    write(dir, 'other.json', '{}');
    assert.equal(
      loadConfig(importing(dir, 'preset.YML, other.json')).owners[0]?.defaults?.features?.wiki,
      false,
    );
  });

  test('a link named as a configuration that leads elsewhere is not read', (t) => {
    const dir = fresh();
    write(dir, 'plain/file', 'secret');
    if (!linked(t, join(dir, 'plain'), join(dir, 'preset.yml'))) return;
    assert.throws(() => loadConfig(importing(dir, 'preset.yml')), /leads to .*plain, which is not/);
  });
});

describe('the token', () => {
  test('surrounding whitespace is dropped', async () => {
    const octokit = createClient('  ghp_value\r\n');
    const { token } = (await octokit.auth()) as { token: string };
    assert.equal(token, 'ghp_value');
  });

  for (const bad of ['ghp_one\ntwo', 'ghp_one two', 'ghp_one\u0007two']) {
    test(`${JSON.stringify(bad)} is refused without being shown`, () => {
      assert.throws(
        () => createClient(bad),
        (error: Error & { code?: string }) =>
          error.code === 'auth.rejected' && !error.message.includes('ghp_one'),
      );
    });
  }

  test('a run with such a token exits 3 and prints none of it', async () => {
    const target = fixture('owner: acme\ndefaults: { features: { wiki: false } }\n', {
      acme: organization([]),
    });
    const run = await target.run(['plan'], undefined, {
      env: { GITHUB_TOKEN: 'ghp_one\ntwo' },
    });
    assert.equal(run.status, 3, run.stderr);
    assert.doesNotMatch(run.stdout + run.stderr, /ghp_one/);
  });
});

describe('a repository name that moved', () => {
  const moved = stubClient({
    'GET /repos/{owner}/{repo}': { id: 5, full_name: 'other/new' },
  }).octokit;
  const context = { octokit: moved, owner: 'acme', account: { login: async () => 'admin' } };

  test('blocks an organization Actions list', async () => {
    const organizationPolicy = {
      actions: { enabled_repositories: 'selected' as const, repositories: ['old'] },
    };
    const { actionsRepositoryIds } =
      (await observeResources(RESOURCES, 'organization', organizationPolicy, context as never)) ??
      {};
    assert.deepEqual(actionsRepositoryIds, {
      old: { problem: '"old" is now "other/new"', code: 'reference.not-found' },
    });
  });

  const rulesets = [
    {
      name: 'gate',
      target_branches: ['main'],
      repositories: { include: ['*'] },
      required_workflows: [{ path: 'ci.yml', repository: 'acme/old' }],
    },
  ];
  const refused = (change: Change | undefined): void => {
    assert.equal(change?.blocked, '"acme/old" is now "other/new"');
    assert.equal(change?.blockedCode, 'reference.not-found');
  };

  test('blocks an organization ruleset', async () => {
    const held = await observeResources(RESOURCES, 'organization', { rulesets }, context as never);
    refused(planOrganization('acme', 'org', held, { rulesets })[0]);
  });

  test('blocks a repository ruleset', async () => {
    const held = await observeResources(RESOURCES, 'repository', { rulesets }, {
      ...context,
      repo: REPOSITORY,
    } as never);
    const changes = planRepo(
      'acme',
      { ...REPOSITORY, structure: held } as RepoDetail,
      { rulesets },
      {
        rulesetCapability: capability('supported', 'public', 'resource-state'),
        ownerKind: 'org',
      },
    );
    refused(changes[0]);
  });

  test('another spelling of the same name is the same repository', async () => {
    const same = stubClient({
      'GET /repos/{owner}/{repo}': { id: 5, full_name: 'ACME/Old' },
    }).octokit;
    const { actionsRepositoryIds } =
      (await observeResources(
        RESOURCES,
        'organization',
        { actions: { enabled_repositories: 'selected', repositories: ['old'] } },
        { ...context, octokit: same } as never,
      )) ?? {};
    assert.deepEqual(actionsRepositoryIds, { old: { id: 5 } });
  });
});

describe('risk of settings', () => {
  const risks = (settings: RepoDetail['settings'], policy: PolicySet): Record<string, string> =>
    Object.fromEntries(
      planRepo('acme', { ...REPOSITORY, settings }, policy, {
        rulesetCapability: capability('supported', 'public', 'resource-state'),
        ownerKind: 'org',
      }).map((change) => [change.key, change.risk]),
    );

  test('turning a protection off is sensitive, and on is normal', () => {
    assert.deepEqual(
      risks(
        { 'security.secret_scanning': true, 'security.vulnerability_alerts': false },
        { security: { secret_scanning: false, vulnerability_alerts: true } },
      ),
      { 'security.secret_scanning': 'sensitive', 'security.vulnerability_alerts': 'normal' },
    );
    assert.deepEqual(
      risks(
        { 'security.secret_scanning_delegated_bypass': true },
        { security: { secret_scanning_delegated_bypass: false } },
      ),
      { 'security.secret_scanning_delegated_bypass': 'sensitive' },
    );
  });

  test('publishing is destructive, and hiding stays sensitive', () => {
    assert.deepEqual(risks({ 'repo.visibility': 'private' }, { repo: { visibility: 'public' } }), {
      'repo.visibility': 'destructive',
    });
    assert.deepEqual(risks({ 'repo.visibility': 'public' }, { repo: { visibility: 'private' } }), {
      'repo.visibility': 'sensitive',
    });
  });
});

function organization(repos: Array<[string, Partial<FakeRepository>]>): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: Object.fromEntries(
      repos.map(([name, held]) => [name, { settings: {}, properties: {}, rulesets: [], ...held }]),
    ),
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const hidden: [string, Partial<FakeRepository>] = [
  'api',
  { settings: { visibility: 'private', private: true, has_wiki: true, archived: false } },
];

const PUBLISHING = `version: 1
owners:
  acme:
    defaults:
      repo: { visibility: public }
      rulesets:
        - { name: protect, target_branches: [main], block_deletion: true }
`;

const published = (config = PUBLISHING): Fixture =>
  fixture(config, { acme: organization([hidden]) });

const APPLY = ['apply', '--yes', '--allow-destructive', '--concurrency', '1'];
const SAVE = ['plan', '--out', 'plan.json', '--concurrency', '1'];
const APPLY_SAVED = [...APPLY, '--plan', 'plan.json'];

const sent = (run: CliRun): string[] =>
  run.writes.map((request) => {
    const body = request.body as { visibility?: string; archived?: boolean } | undefined;
    const what = body?.visibility ?? (body?.archived === undefined ? '' : 'archived');
    return `${request.method} ${request.path} ${what}`.trim();
  });

describe('publishing a repository', () => {
  test('is sent after what protects it, and archiving stays last', async () => {
    const target = published(
      PUBLISHING.replace('visibility: public', 'visibility: public, archived: true'),
    );
    const run = await target.run(APPLY);
    assert.deepEqual(sent(run), [
      'POST /repos/acme/api/rulesets',
      'PATCH /repos/acme/api public',
      'PATCH /repos/acme/api archived',
    ]);
  });

  test('is not sent when a protection fails', async () => {
    const target = published();
    target.edit((state) => {
      state.failures['POST /repos/acme/api/rulesets'] = 422;
    });
    const run = await target.run(APPLY);
    assert.deepEqual(sent(run), ['POST /repos/acme/api/rulesets']);
    assert.match(run.stdout, /would have become public without a protection/);
  });

  test('does not wait for a protection that planning blocked', async () => {
    const target = published(
      PUBLISHING.replace('block_deletion: true', 'bypass: [{ teams: [nobody] }]'),
    );
    const run = await target.run(APPLY);
    assert.deepEqual(sent(run), ['PATCH /repos/acme/api public']);
  });

  test('goes before its Pages site, without waiting for a secret that has no value', async () => {
    const target = published(`${PUBLISHING}      pages: { build: workflow }
      actions:
        secrets: { PRESENT: { from_env: OCTOFORM_SECRET_PRESENT } }
      environments:
        - name: production
          wait_minutes: 5
          variables: { REGION: eu }
          secrets: { MISSING: { from_env: OCTOFORM_SECRET_MISSING } }
`);
    const run = await target.run([...APPLY, '--format', 'json'], '', {
      env: { OCTOFORM_SECRET_PRESENT: 'one', OCTOFORM_SECRET_MISSING: undefined },
    });

    const writes = run.writes.map(({ method, path }) => `${method} ${path}`);
    const at = (end: string): number => writes.findIndex((write) => write.endsWith(end));
    const publication = at('PATCH /repos/acme/api');
    assert.ok(publication > at('/rulesets'), writes.join('\n'));
    assert.ok(publication > at('/environments/production'), writes.join('\n'));
    assert.ok(at('POST /repos/acme/api/pages') > publication, writes.join('\n'));
    assert.ok(at('/actions/secrets/PRESENT') >= 0, writes.join('\n'));
    assert.equal(at('/secrets/MISSING'), -1);
    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.match(run.stdout, /"blockedCode": *"secret\.unavailable"/);
    assert.doesNotMatch(run.stdout, /without a protection/);
  });

  /** The writes of a publication where creating an environment of this name fails. */
  async function failingEnvironment(name: string, saved: boolean): Promise<string[]> {
    const target = published(`${PUBLISHING}      environments:
        - name: ${name}
          variables: { REGION: eu }
          secrets: { TOKEN: { from_env: OCTOFORM_SECRET_TOKEN } }
`);
    target.edit((state) => {
      state.failures[`PUT /repos/acme/api/environments/${name}`] = 422;
    });
    const env = { OCTOFORM_SECRET_TOKEN: 'one' };
    if (saved) await target.run(SAVE, '', { env });
    return sent(await target.run(saved ? APPLY_SAVED : APPLY, '', { env }));
  }

  for (const saved of [false, true]) {
    test(`waits for an environment named like its contents, by apply${saved ? ' --plan' : ''}`, async () => {
      assert.deepEqual((await failingEnvironment('eu.variables.prod', saved)).sort(), [
        'POST /repos/acme/api/rulesets',
        'PUT /repos/acme/api/environments/eu.variables.prod',
      ]);
    });
  }

  test('does not wait for what an environment holds', async () => {
    const target = published(`${PUBLISHING}      environments:
        - name: eu.secrets.prod
          variables: { REGION: eu }
`);
    target.edit((state) => {
      state.failures['POST /repos/acme/api/environments/eu.secrets.prod/variables'] = 422;
    });
    const writes = sent(await target.run(APPLY));
    assert.ok(writes.includes('PATCH /repos/acme/api public'), writes.join('\n'));
  });

  test('that fails leaves its Pages site uncreated, for that reason', async () => {
    const target = published(`${PUBLISHING}      pages: { build: workflow }
`);
    target.edit((state) => {
      state.failures['POST /repos/acme/api/rulesets'] = 422;
    });
    const run = await target.run(APPLY);
    assert.deepEqual(sent(run), ['POST /repos/acme/api/rulesets']);
    assert.match(
      run.stdout,
      /pages[^\n]*takes it on a public repository, and this one was not made public/,
    );
  });
});

/** Rewrite the saved plan of a fixture. */
function edit(target: Fixture, change: (artifact: PlanArtifact) => void): void {
  const path = join(target.dir, 'plan.json');
  const artifact = JSON.parse(readFileSync(path, 'utf8')) as PlanArtifact;
  change(artifact);
  writeFileSync(path, JSON.stringify(artifact));
}

const drop = (artifact: PlanArtifact, key: string): void => {
  for (const owner of artifact.owners) {
    owner.changes = owner.changes.filter((change) => change.key !== key);
  }
};

function assertRefused(run: CliRun, named: RegExp): void {
  assert.equal(run.status, 2, run.stdout + run.stderr);
  assert.deepEqual(run.writes, []);
  assert.match(run.stderr, named);
}

describe('a saved plan', () => {
  async function saved(config = PUBLISHING, status = 1): Promise<Fixture> {
    const target = published(config);
    const run = await target.run(SAVE);
    assert.equal(run.status, status, run.stderr + run.stdout);
    return target;
  }

  test('without a change another one waits for is refused, naming both', async () => {
    const target = await saved();
    edit(target, (artifact) => drop(artifact, 'rulesets.protect'));
    assertRefused(
      await target.run(APPLY_SAVED),
      /acme\/api {2}repo\.visibility: waits for acme\/api#rulesets\.protect, which would be applied/,
    );
  });

  test('without the branch protection an environment secret waits for is refused', async () => {
    const target = fixture(
      `version: 1
owners:
  acme:
    defaults:
      branch_protection: [{ branch: main, enforce_admins: true }]
      environments:
        - name: production
          deploy_from: protected_branches
          secrets: { TOKEN: { from_env: OCTOFORM_SECRET_TOKEN } }
`,
      { acme: organization([hidden]) },
    );
    const env = { OCTOFORM_SECRET_TOKEN: 'one' };
    const planned = await target.run(SAVE, '', { env });
    assert.equal(planned.status, 1, planned.stderr + planned.stdout);
    edit(target, (artifact) => drop(artifact, 'branch_protection.main'));

    assertRefused(
      await target.run(APPLY_SAVED, '', { env }),
      /secrets\.TOKEN: waits for acme\/api#branch_protection\.main, which would be applied/,
    );
  });

  test('without the organization change another one waits for is refused', async () => {
    const target = await saved(`version: 1
owners:
  acme:
    organization:
      teams: { core: { description: Core, privacy: closed } }
    defaults:
      access: { teams: { core: push } }
`);
    edit(target, (artifact) => drop(artifact, 'organization.teams.core'));
    assertRefused(
      await target.run(APPLY_SAVED),
      /access\.teams\.core: waits for acme#organization\.teams\.core, which would be applied/,
    );
  });

  test('applies when what a change waits for is blocked, as apply does', async () => {
    const config = PUBLISHING.replace('block_deletion: true', 'bypass: [{ teams: [nobody] }]');
    const target = await saved(config, 4);
    const run = await target.run(APPLY_SAVED);
    assert.deepEqual(sent(run), ['PATCH /repos/acme/api public'], run.stderr);
  });

  test('holding a change twice is not a plan', async () => {
    const target = await saved();
    edit(target, ({ owners }) => owners[0]?.changes.push(...owners[0].changes.slice(0, 1)));
    assertRefused(await target.run(APPLY_SAVED), /holds the change "acme\/api#.*" twice/);
  });

  test('holding an owner twice is not a plan', async () => {
    const target = await saved();
    edit(target, ({ owners }) =>
      owners.push({ ...owners[0]!, login: 'ACME', changes: [], blocked: [] }),
    );
    assertRefused(await target.run(APPLY_SAVED), /holds the owner "ACME" twice/);
  });

  test('shows its configuration and takes the same one given with --config', async () => {
    const target = await saved();
    const run = await target.run([
      ...APPLY_SAVED,
      '--config',
      './octoform.yml',
      '--format',
      'json',
    ]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stderr, /Configuration: .*octoform\.yml/);
    const { owners } = JSON.parse(run.stdout) as {
      owners: Array<{ result: { configPath: string } }>;
    };
    assert.match(owners[0]?.result.configPath ?? '', /octoform\.yml$/);
  });

  test('is refused with another configuration given', async () => {
    const target = await saved();
    write(target.dir, 'other.yml', PUBLISHING);
    const run = await target.run([...APPLY_SAVED, '--config', 'other.yml', '--format', 'json']);
    assertRefused(run, /not .*other\.yml given with --config/);
    assert.equal(
      (JSON.parse(run.stdout) as { error: { code: string } }).error.code,
      'usage.invalid-value',
    );
    assert.deepEqual(run.requests, []);
  });

  test('has to record every source that is loaded', async () => {
    const target = await saved();
    const path = join(target.dir, 'plan.json');
    const artifact = JSON.parse(readFileSync(path, 'utf8')) as PlanArtifact;
    const result = verifyPlanArtifact(
      { ...artifact, sourceDigests: {} },
      {
        actor: artifact.actor,
        ownerIds: new Map(artifact.owners.map((owner) => [owner.login, owner.id])),
      },
    );
    assert.equal(result.valid === false && result.reason, 'source-digest-mismatch');
    assert.match(result.valid ? '' : result.detail, /the plan does not record it/);
  });
});

describe('errors about files a saved plan names', () => {
  async function saved(): Promise<Fixture> {
    const target = published();
    const run = await target.run(SAVE);
    assert.equal(run.status, 1, run.stderr + run.stdout);
    return target;
  }

  test('a configuration that cannot be reloaded is not quoted', async () => {
    const target = await saved();
    const secret = write(target.dir, 'key', 'TOKEN: [hidden-value');
    edit(target, (artifact) => {
      artifact.configPath = secret;
    });
    const run = await target.run([...APPLY_SAVED, '--format', 'json']);
    assertRefused(run, /run octoform config validate --config with that path to see why/);
    assert.doesNotMatch(run.stdout + run.stderr, /hidden-value/);
  });

  test('a plan that is not JSON is not quoted', async () => {
    const target = await saved();
    write(target.dir, 'plan.json', 'hidden-value');
    const run = await target.run(APPLY_SAVED);
    assertRefused(run, /is not valid JSON/);
    assert.doesNotMatch(run.stdout + run.stderr, /hidden-value/);
  });
});

const shown: [string, Partial<FakeRepository>] = [
  'api',
  {
    settings: {
      visibility: 'private',
      private: true,
      archived: false,
      security_and_analysis: { secret_scanning: { status: 'disabled' } },
    },
  },
];

const PUBLIC_SETTINGS = `version: 1
owners:
  acme:
    defaults:
      repo: { visibility: public }
      security: { secret_scanning: true, private_vulnerability_reporting: true }
`;

const PROTECTED = `      rulesets:
        - { name: protect, target_branches: [main], block_deletion: true }
`;

describe('settings of a public repository', () => {
  const target = (config: string): Fixture => fixture(config, { acme: organization([shown]) });
  const paths = (run: CliRun): string[] =>
    run.writes.map((request) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      return `${request.method} ${request.path} ${Object.keys(body).sort().join(',')}`.trim();
    });

  test('are sent after publishing, under the new name of a renamed repository', async () => {
    const run = await target(
      `${PUBLIC_SETTINGS}${PROTECTED}    repos:
      api:
        repo: { name: renamed, rename_from: [api] }
`,
    ).run(APPLY);
    assert.deepEqual(
      paths(run),
      [
        'PATCH /repos/acme/api name',
        'POST /repos/acme/renamed/rulesets bypass_actors,conditions,enforcement,name,rules,target',
        'PATCH /repos/acme/renamed visibility',
        'PATCH /repos/acme/renamed security_and_analysis',
        'PUT /repos/acme/renamed/private-vulnerability-reporting',
      ],
      run.stderr + run.stdout,
    );
  });

  test('are sent after publishing also when nothing else holds it back', async () => {
    const run = await target(PUBLIC_SETTINGS).run(APPLY);
    assert.deepEqual(paths(run), [
      'PATCH /repos/acme/api visibility',
      'PATCH /repos/acme/api security_and_analysis',
      'PUT /repos/acme/api/private-vulnerability-reporting',
    ]);
  });

  test('are not attempted when the repository is not made public', async () => {
    const held = target(`${PUBLIC_SETTINGS}${PROTECTED}`);
    held.edit((state) => {
      state.failures['POST /repos/acme/api/rulesets'] = 422;
    });
    const run = await held.run(APPLY);
    assert.deepEqual(
      run.writes.map((request) => request.path),
      ['/repos/acme/api/rulesets'],
    );
    assert.match(run.stdout, /takes it on a public repository, and this one was not made public/);
  });

  const change = (key: string, to: unknown, blocked?: string): Change => ({
    id: `acme/api#${key}`,
    owner: 'acme',
    repo: 'api',
    key,
    from: null,
    to,
    operation: 'update',
    risk: 'normal',
    prerequisites: [],
    ...(blocked === undefined ? {} : { blocked }),
  });
  const waiting = (changes: Change[]): string[] =>
    withPrerequisites(changes)
      .filter((held) => held.prerequisites.includes('acme/api#repo.visibility'))
      .map((held) => held.key);
  const settings = [
    change('actions.fork_pull_requests.approval', 'all_external_contributors'),
    change('actions.selected_actions.github_owned_allowed', true),
    change('actions.selected_actions.patterns', ['acme/*']),
    change('security.secret_scanning_push_protection', true),
    change('security.code_scanning_default_setup', true),
    change('security.secret_scanning', false),
    change('security.vulnerability_alerts', true),
    change('security.secret_scanning_non_provider_patterns', true),
    change('security.secret_scanning_ai_detection', true),
    change('security.secret_scanning_delegated_alert_dismissal', true),
    change('security.secret_scanning_delegated_bypass', true),
    change('security.secret_scanning_bypass_reviewers', ['team core (always)']),
    change('security.code_scanning.query_suite', 'extended'),
    change('pages', 'a site built by a workflow'),
    change('pages.domain', 'docs.example.com'),
    change('webhooks.https://example.com.active', true),
    change('actions.secrets.TOKEN', 'value from OCTOFORM_SECRET_TOKEN'),
  ];

  test('are the ones GitHub takes only there', () => {
    assert.deepEqual(waiting([change('repo.visibility', 'public'), ...settings]), [
      'actions.fork_pull_requests.approval',
      'actions.selected_actions.github_owned_allowed',
      'actions.selected_actions.patterns',
      'security.secret_scanning_push_protection',
      'security.code_scanning_default_setup',
      'security.secret_scanning_non_provider_patterns',
      'security.secret_scanning_ai_detection',
      'security.secret_scanning_delegated_alert_dismissal',
      'security.secret_scanning_delegated_bypass',
      'security.secret_scanning_bypass_reviewers',
      'security.code_scanning.query_suite',
      'pages',
      'pages.domain',
    ]);
    assert.deepEqual(waiting([change('repo.visibility', 'public'), change('pages', null)]), []);
  });

  test('wait for no publication that is blocked or not planned', () => {
    assert.deepEqual(waiting(settings), []);
    assert.deepEqual(waiting([change('repo.visibility', 'public', 'no'), ...settings]), []);
  });
});

describe('the repository of a required workflow', () => {
  const ruleset = (repository: string): string =>
    `{ name: gate, target_branches: [main], required_workflows: [{ path: ci.yml, repository: ${repository} }] }`;

  for (const [where, block] of [
    ['repository', 'defaults:\n  rulesets'],
    ['organization', 'organization:\n  rulesets'],
  ]) {
    test(`has to be owner/name in a ${where} ruleset`, () => {
      const dir = fresh();
      const load = (repository: string): unknown =>
        loadConfig(
          write(dir, 'octoform.yml', `owner: acme\n${block}:\n    - ${ruleset(repository)}\n`),
        );
      assert.throws(
        () => load('shared'),
        (error: Error & { code?: string }) =>
          error.code === 'config.invalid' &&
          /has to be owner\/name, not "shared"/.test(error.message),
      );
      assert.doesNotThrow(() => load('acme/shared'));
    });
  }
});
