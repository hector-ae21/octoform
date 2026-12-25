import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../src/config/resolve.js';

const OWNER = 'example-org';
const REPO = 'octoform-live-test';
const REPO_PATH = `/repos/${OWNER}/${REPO}`;

test('the guard lets through only the test repository, test names and listed settings', async () => {
  const { isAllowed, guard } = await load<Guard>('guard.mjs');
  const context = contextFor();
  const allowed = [
    { repo: REPO, key: 'features.issues' },
    { key: 'organization.teams.octoform-live-test' },
    { key: 'organization.membership.octoform-live-test.Operator' },
    { key: 'organization.roles.all_repo_read.teams.octoform-live-test' },
    { key: 'organization.rulesets.octoform-live-test-org' },
    { key: 'organization.profile.location' },
  ];
  const refused = [
    { repo: 'another', key: 'features.issues' },
    { repo: REPO, key: 'repo.visibility' },
    { repo: REPO, key: 'repo.name' },
    { key: 'organization.teams.developers' },
    { key: 'organization.membership.octoform-live-test.somebody' },
    { key: 'organization.roles.all_repo_read.teams.developers' },
    { key: 'organization.members.base_permission' },
    { key: 'organization.profile.location', operation: 'delete' },
    { key: 'organization.actions.retention_days' },
  ];
  for (const change of allowed) assert.ok(isAllowed(change, context), change.key);
  for (const change of refused) assert.ok(!isAllowed(change, context), change.key);
  assert.throws(
    () =>
      guard([], context, {
        owners: {
          [OWNER]: { organization: { rulesets: [{ name: 'wide', repositories: {} }] } },
        },
      }),
    /not limited/,
  );
});

test('two snapshots compare without volatile fields and list order', async () => {
  const { stable, compareSnapshots } = await load<Snapshot>('snapshot.mjs');
  const before = { a: { updated_at: '1', list: [{ n: 2 }, { n: 1 }] }, b: 1 };
  const after = { a: { updated_at: '2', list: [{ n: 1 }, { n: 2 }] }, b: 1 };
  assert.deepEqual(compareSnapshots(stable(before), stable(after)), []);
  assert.deepEqual(compareSnapshots(stable(before), stable({ ...after, b: 2 })), [['b']]);
});

test('a repository in use is refused before anything is written', async () => {
  const { preflight, checkArguments } = await load<Preflight>('preflight.mjs');
  assert.throws(
    () => checkArguments({ owner: OWNER, repo: REPO, confirm: REPO }),
    /--confirm has to be exactly/,
  );
  assert.throws(
    () => checkArguments({ owner: OWNER, repo: 'website', confirm: `${OWNER}/website` }),
    /has to contain/,
  );
  const github = fakeGitHub({
    [`${REPO_PATH}/branches`]: [{ name: 'main' }, { name: 'other' }],
    [`${REPO_PATH}/labels`]: [{ name: 'bug' }, { name: 'mine' }],
    [`${REPO_PATH}/environments`]: { environments: [{ name: 'production' }] },
    [`/orgs/${OWNER}/teams`]: [{ slug: 'octoform-live-test' }],
  });
  await assert.rejects(preflight(github, { owner: OWNER, repo: REPO }), (error) => {
    const { message } = error as Error;
    for (const reason of ['more than one branch', 'environments', 'labels', 'team']) {
      assert.match(message, new RegExp(reason));
    }
    return true;
  });
  assert.deepEqual(github.writes, []);
});

test('every policy of the phases loads as a configuration', async () => {
  const { PHASES } = await load<Phases>('phases.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'octoform-live-policies-'));
  try {
    const path = join(directory, 'octoform.yml');
    for (const phase of PHASES) {
      for (const step of phase.steps(contextFor())) {
        writeFileSync(path, JSON.stringify(step.policy));
        assert.doesNotThrow(() => loadConfig(path), `${phase.id}: ${step.name}`);
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

for (const failing of ['create', 'update', 'saved-plan', 'remove', 'restore']) {
  test(`a failure in the ${failing} phase still cleans up, in order`, async () => {
    const { run, writes } = await runWithFailure(failing);
    assert.equal(run.exitCode, 1);
    assert.equal(run.phases.find(({ id }) => id === failing)?.error, 'apply exploded');
    assert.deepEqual(run.left, []);
    assert.deepEqual(writes, [
      `DELETE /repos/${OWNER}/${REPO}/environments/octoform-live-test`,
      `DELETE /repos/${OWNER}/${REPO}/labels/octoform-live-test`,
      `DELETE /orgs/${OWNER}/properties/schema/octoform-live-test`,
      `DELETE /orgs/${OWNER}/teams/octoform-live-test`,
      `PATCH /orgs/${OWNER}`,
      `PATCH ${REPO_PATH}`,
    ]);
  });
}

test('the report names no other repository and holds no token', async () => {
  const { renderReport } = await load<Report>('report.mjs');
  const report = renderReport(
    {
      context: contextFor(),
      phases: [{ id: 'create', steps: [], duration: 1, error: 'secret-project: token123' }],
      left: [],
      differences: [['repositories', 'secret-project', 'labels']],
      repositories: ['secret-project', REPO],
      exitCode: 1,
    },
    { date: '2026-01-01', version: '0.0.0', token: 'token123' },
  );
  assert.doesNotMatch(report, /secret-project|token123/);
  assert.match(report, /1 other repositories differ/);
});

test('the report says which changes GitHub showed late', async () => {
  const { renderReport } = await load<Report>('report.mjs');
  const step = {
    name: 'one',
    changes: [],
    blocked: [],
    settledLate: { keys: ['features.issues', 'features.wiki'], plans: 2 },
  };
  const report = renderReport(
    {
      context: contextFor(),
      phases: [{ id: 'create', steps: [step], duration: 1 }],
      left: [],
      differences: [],
      repositories: [REPO],
      exitCode: 0,
    },
    { date: '2026-01-01', version: '0.0.0' },
  );
  assert.match(
    report,
    /- GitHub took 2 more reading\(s\) to show: features\.issues, features\.wiki/,
  );
});

test('a result with an exit status that was not expected is not called missing', async () => {
  const { runSuite } = await load<Runner>('run.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'octoform-live-run-'));
  try {
    const run = await runSuite({
      github: fakeGitHub({}),
      cli: async () => ({ ...answer({ changes: [], blocked: [] }), status: 5 }),
      owner: OWNER,
      repo: REPO,
      directory,
      phases: [
        {
          id: 'create',
          steps: () => [{ kind: 'converge', name: 'one', policy: {}, expectBlocked: [] }],
        },
      ],
    });
    assert.equal(run.phases[0]?.error, 'plan exited 5 with a result that was not expected');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

/**
 * Run the suite against fakes where every plan has the same changes and the
 * apply of one phase fails.
 */
async function runWithFailure(failing: string) {
  const { runSuite } = await load<Runner>('run.mjs');
  const { PHASES } = await load<Phases>('phases.mjs');
  const github = fakeGitHub({});
  const changes = [
    { key: 'organization.profile.location' },
    { key: 'organization.teams.octoform-live-test' },
    { key: 'organization.properties.octoform-live-test' },
    { repo: REPO, key: 'features.issues' },
    { repo: REPO, key: 'labels.octoform-live-test' },
    { repo: REPO, key: 'environments.octoform-live-test' },
  ];
  let current = '';
  let applied = false;
  const phases = PHASES.map((phase) => ({
    ...phase,
    steps: () => {
      current = phase.id;
      applied = false;
      return [
        {
          kind: 'converge',
          name: phase.id,
          policy: { version: 1 },
          expectBlocked: [] as string[],
        },
      ];
    },
  }));
  const cli = async (args: string[]) => {
    if (args[0] === 'apply') {
      github.answers[`/orgs/${OWNER}`] = { plan: { name: 'team' }, location: 'Changed' };
      if (current === failing) throw new Error('apply exploded');
      applied = true;
      return answer({ outcomes: [], blocked: [] });
    }
    return answer({ changes: applied ? [] : changes, blocked: [] });
  };
  const directory = await mkdtemp(join(tmpdir(), 'octoform-live-run-'));
  try {
    const run = await runSuite({
      github,
      cli,
      owner: OWNER,
      repo: REPO,
      directory,
      phases,
    });
    return { run, writes: github.writes };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function answer(result: object) {
  return { status: 0, document: { owners: [{ result }] } };
}

function fakeGitHub(overrides: Record<string, unknown>) {
  const answers: Record<string, unknown> = {
    '/user': { login: 'operator' },
    [`/orgs/${OWNER}`]: { plan: { name: 'team' }, location: 'Here' },
    [`/orgs/${OWNER}/repos?type=all`]: [{ name: REPO }],
    [REPO_PATH]: { private: false, has_issues: true, topics: [] },
    [`${REPO_PATH}/branches`]: [{ name: 'main' }],
    [`${REPO_PATH}/labels`]: [],
    [`${REPO_PATH}/milestones?state=all`]: [],
    [`/orgs/${OWNER}/teams`]: [],
    [`/orgs/${OWNER}/properties/schema`]: [],
    ...overrides,
  };
  const writes: string[] = [];
  return {
    answers,
    writes,
    read: async (path: string) =>
      path in answers
        ? { status: 200, body: structuredClone(answers[path]) }
        : { status: 404, body: { message: 'Not Found' } },
    write: async (method: string, path: string) => {
      writes.push(`${method} ${path}`);
      return { status: 204, body: null };
    },
  };
}

function contextFor() {
  return {
    owner: OWNER,
    repo: REPO,
    actor: 'operator',
    plan: 'team',
    free: false,
    private: false,
    branch: 'main',
    role: 'all_repo_read',
    organization: { location: 'Here' },
    repository: { settings: { has_issues: true }, topics: [] },
  };
}

async function load<Module>(name: string): Promise<Module> {
  const url = pathToFileURL(resolve(process.cwd(), 'scripts/live', name)).href;
  return (await import(url)) as Module;
}

interface Change {
  repo?: string;
  key: string;
  operation?: string;
}

interface Guard {
  isAllowed: (change: Change, context: object) => boolean;
  guard: (changes: Change[], context: object, policy?: object) => void;
}

interface Snapshot {
  stable: (value: unknown) => unknown;
  compareSnapshots: (before: unknown, after: unknown) => string[][];
}

interface Preflight {
  checkArguments: (values: { owner: string; repo: string; confirm: string }) => void;
  preflight: (github: object, options: object) => Promise<unknown>;
}

interface Phases {
  PHASES: Array<{
    id: string;
    steps: (context: object) => Array<{ name: string; policy: object }>;
  }>;
}

interface Runner {
  runSuite: (options: object) => Promise<{
    exitCode: number;
    left: string[];
    phases: Array<{ id: string; error?: string }>;
  }>;
}

interface Report {
  renderReport: (run: object, about: object) => string;
}
