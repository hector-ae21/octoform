/** The whole live suite against the fake GitHub, which the built CLI reads too. */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { fixture } from './support/cli-harness.js';
import { serve } from './support/fake-github.js';
import type { FakeOwner, FakeState } from './support/fake-github.js';

const OWNER = 'example-org';
const REPO = 'octoform-live-test';
const ACTIONS = `/orgs/${OWNER}/actions`;
const FORK_APPROVAL = `PUT ${ACTIONS}/permissions/fork-pr-contributor-approval`;

for (const account of [
  { name: 'a paid organization', plan: 'team', private: false },
  { name: 'a free organization', plan: 'free', private: false },
  { name: 'a private repository of a free organization', plan: 'free', private: true },
]) {
  test(`every phase passes on ${account.name} and leaves it as it was`, async () => {
    const { run, before, after } = await runLive(account);
    assert.deepEqual(
      run.phases.flatMap(({ id, error, skipped }) => (error || skipped ? [{ id, error }] : [])),
      [],
    );
    assert.equal(run.exitCode, 0);
    assert.deepEqual(run.left, []);
    assert.deepEqual(run.differences, []);
    assertRestored(before, after);
    const written = run.phases
      .find(({ id }) => id === 'organization-actions')
      ?.steps.flatMap((step) => step.changes.map(({ key }) => key));
    for (const key of [
      'organization.actions.retention_days',
      'organization.actions.fork_pull_requests.approval',
      'organization.actions.variables.OCTOFORM_LIVE_TEST',
    ]) {
      assert.ok(written?.includes(key), key);
    }
    assert.equal(
      written?.includes('organization.actions.runner_groups.octoform-live-test'),
      account.plan !== 'free',
    );
  });
}

for (const scenario of [
  {
    name: 'a write of the organization phase fails half way',
    route: FORK_APPROVAL,
    status: 500,
    error: /apply failed: organization\.actions\.fork_pull_requests\.approval/,
  },
  {
    name: 'GitHub refuses the fork approval',
    route: FORK_APPROVAL,
    status: 409,
    error: /blocked: organization\.actions\.fork_pull_requests\.approval: GitHub does not let/,
  },
  {
    name: 'GitHub refuses the organization variable',
    route: `POST ${ACTIONS}/variables`,
    status: 409,
    error: /blocked: organization\.actions\.variables\.OCTOFORM_LIVE_TEST: GitHub does not let/,
  },
]) {
  test(`when ${scenario.name}, the original state comes back`, async () => {
    const { run, before, after } = await runLive(
      { plan: 'team', private: false },
      { [scenario.route]: scenario.status },
    );
    const failed = run.phases.find(({ id }) => id === 'organization-actions');
    assert.match(failed?.error ?? '', scenario.error);
    assert.ok(
      after.requests.some(
        ({ method, path }) =>
          method === 'PUT' && path === `${ACTIONS}/permissions/artifact-and-log-retention`,
      ),
      'something else was written before',
    );
    assert.equal(run.exitCode, 1);
    assert.deepEqual(run.left, []);
    assert.deepEqual(run.differences, []);
    assertRestored(before, after);
  });
}

test('a change GitHub shows on the second reading passes and is reported', async () => {
  const { run, waits } = await runLive({ plan: 'team', private: false }, {}, 1);
  assert.equal(run.exitCode, 0);
  assert.deepEqual(waits, [5000]);
  const [step] = run.phases[0]?.steps ?? [];
  assert.deepEqual(step?.settledLate, { keys: step?.changes.map(({ key }) => key), plans: 1 });
});

test('a change GitHub never shows fails naming it, and is cleaned up', async () => {
  const { run, waits, before, after } = await runLive(
    { plan: 'team', private: false },
    {},
    Infinity,
  );
  assert.deepEqual(waits, [5000, 10000, 20000]);
  const [phase] = run.phases;
  const changes = phase?.steps[0]?.changes ?? [];
  assert.ok(changes.length > 0);
  assert.equal(
    phase?.error,
    `still pending: ${changes
      .map(
        ({ key, from, to }) =>
          `${key}: ${JSON.stringify(from ?? null)} -> ${JSON.stringify(to ?? null)}`,
      )
      .join('; ')}`,
  );
  assert.equal(run.exitCode, 1);
  assert.deepEqual(run.left, []);
  assert.deepEqual(run.differences, []);
  assertRestored(before, after);
});

test('a removal the role should keep blocked fails the run when it is not', async () => {
  const { run } = await runLive({ plan: 'team', private: false }, {}, 0, (state) => {
    for (const role of (state.owners[OWNER] as FakeOwner).roles) delete role.base_role;
  });
  assert.equal(
    run.phases.find(({ id }) => id === 'remove')?.error,
    'not blocked as expected: access.teams.octoform-live-test',
  );
});

/**
 * Run the suite against the fake. After the first apply, that many readings
 * answer with the plan made before it, as a late GitHub read would.
 */
async function runLive(
  account: { plan: string; private: boolean },
  failures: Record<string, number> = {},
  staleReadings = 0,
  arrange: (state: FakeState) => void = () => undefined,
) {
  const waits: number[] = [];
  let planned: { status: number; document: unknown } | undefined;
  let applied = false;
  let stale = staleReadings;
  const target = fixture('version: 1\n', { [OWNER]: organization(account) });
  target.edit((state) => {
    state.users = { admin: 1 };
    state.failures = { ...failures, ...refusedByPlan(account) };
    arrange(state);
  });
  const before = target.state();
  const github = await load<Client>('github.mjs');
  const { runSuite } = await load<Runner>('run.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'octoform-live-fake-'));
  try {
    const run = await runSuite({
      github: github.createGitHub('fake-token', {
        fetch: async (input, init) => {
          let answer: Promise<Response> | undefined;
          target.edit((state) => {
            const unserved = { status: 404, data: { message: 'Not Found' } };
            answer = serve(state, unserved)(input, init);
          });
          return await (answer as Promise<Response>);
        },
      }),
      cli: async (args: string[]) => {
        if (applied && args[0] === 'plan' && stale > 0) {
          stale -= 1;
          return planned;
        }
        const { status, stdout } = await target.run([...args, '--format', 'json']);
        const answered = { status, document: JSON.parse(stdout) as unknown };
        if (args[0] === 'apply') applied = true;
        else if (!applied) planned = answered;
        return answered;
      },
      wait: async (milliseconds: number) => {
        waits.push(milliseconds);
      },
      owner: OWNER,
      repo: REPO,
      directory,
    });
    return { run, waits, before, after: target.state() };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** What the fake holds of the things the suite writes, read without the suite. */
function assertRestored(before: FakeState, after: FakeState): void {
  const held = (state: FakeState) => {
    const org = state.owners[OWNER] as FakeOwner;
    const repo = org.repos[REPO];
    return {
      location: org.settings.location,
      teams: org.teams,
      properties: org.properties,
      rulesets: org.rulesets,
      roles: org.roles,
      variables: org.variables ?? [],
      runnerGroups: org.runnerGroups ?? [],
      repository: {
        issues: repo?.settings.has_issues,
        description: repo?.settings.description ?? '',
        topics: repo?.settings.topics,
        properties: repo?.properties,
        rulesets: repo?.rulesets,
        labels: repo?.labels ?? [],
        milestones: repo?.milestones ?? [],
        environments: repo?.environments ?? [],
        variables: repo?.variables ?? [],
        protection: repo?.protection ?? {},
      },
    };
  };
  assert.deepEqual(held(after), held(before));
}

function organization(account: { plan: string; private: boolean }): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: { location: 'Here', plan: { name: account.plan } },
    repos: {
      [REPO]: {
        settings: {
          has_issues: true,
          delete_branch_on_merge: false,
          allow_update_branch: false,
          description: null,
          homepage: null,
          topics: [],
          ...(account.private ? { private: true, visibility: 'private' } : {}),
        },
        properties: {},
        rulesets: [],
      },
    },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [{ id: 9, name: 'all_repo_read', users: [], teams: [], base_role: 'read' }],
    admins: ['admin'],
  };
}

/** The reads a free organization is refused. */
function refusedByPlan(account: { plan: string; private: boolean }): Record<string, number> {
  if (account.plan !== 'free') return {};
  const repo = `/repos/${OWNER}/${REPO}`;
  return {
    [`GET /orgs/${OWNER}/rulesets`]: 403,
    ...(account.private
      ? { [`GET ${repo}/rulesets`]: 403, [`GET ${repo}/branches/main/protection`]: 403 }
      : {}),
  };
}

async function load<Module>(name: string): Promise<Module> {
  const url = pathToFileURL(resolve(process.cwd(), 'scripts/live', name)).href;
  return (await import(url)) as Module;
}

interface Client {
  createGitHub: (token: string, options: { fetch: typeof fetch }) => object;
}

interface Runner {
  runSuite: (options: object) => Promise<{
    exitCode: number;
    left: string[];
    differences: string[][];
    phases: Array<{
      id: string;
      error?: string;
      skipped?: string;
      steps: Array<{
        changes: Array<{ key: string; from?: unknown; to?: unknown }>;
        settledLate?: { keys: string[]; plans: number };
      }>;
    }>;
  }>;
}
