/** How many requests `plan` sends as accounts and repositories grow. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun } from './support/cli-harness.js';
import type { FakeRequest, FakeState } from './support/fake-github.js';
import { scaledConfig, scaledOwners } from './support/scale.js';
import type { Scale } from './support/types.js';

/** The token check, which also names the account the run acts as. */
const PER_RUN = { 'GET /user': 1 };

/**
 * `GET /orgs/{org}` tells an organization from a user, and its answer is also
 * the profile and member settings.
 */
const PER_ACCOUNT = {
  'GET /orgs/{org}': 1,
  'GET /orgs/{org}/properties/schema': 1,
  'GET /orgs/{org}/actions/permissions': 1,
  'GET /orgs/{org}/actions/permissions/workflow': 1,
  'GET /orgs/{org}/teams': 1,
};

/** Listings of 100 entries a page, of which an empty one still costs a page. */
const PER_PAGE_OF_REPOSITORIES = {
  'GET /orgs/{org}/repos': 1,
  'GET /orgs/{org}/properties/values': 1,
};

/**
 * One read of the repository and what the policy declares: one security setting
 * with an endpoint of its own, three Actions settings, direct collaborators,
 * invitations, teams, labels, the ruleset list and the one ruleset it manages.
 * Property values come from the organization's listing.
 */
const PER_REPOSITORY = {
  'GET /repos/{org}/{repo}': 1,
  'GET /repos/{org}/{repo}/vulnerability-alerts': 1,
  'GET /repos/{org}/{repo}/actions/permissions': 1,
  'GET /repos/{org}/{repo}/actions/permissions/workflow': 1,
  'GET /repos/{org}/{repo}/actions/permissions/artifact-and-log-retention': 1,
  'GET /repos/{org}/{repo}/collaborators': 1,
  'GET /repos/{org}/{repo}/invitations': 1,
  'GET /repos/{org}/{repo}/teams': 1,
  'GET /repos/{org}/{repo}/labels': 1,
  'GET /repos/{org}/{repo}/rulesets': 1,
  'GET /repos/{org}/{repo}/rulesets/{id}': 1,
};

/** The most requests one repository has open at once: those of one family of settings. */
const REQUESTS_PER_REPOSITORY_AT_ONCE = 3;

const route = ({ method, path }: FakeRequest): string =>
  `${method} ${path
    .replace(/org-\d+/, '{org}')
    .replace(/repo-\d+/, '{repo}')
    .replace(/\/rulesets\/\d+$/, '/rulesets/{id}')}`;

function tally(keys: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

function budget({ accounts, repositories }: Scale): Record<string, number> {
  const held = Object.values(scaledOwners({ accounts, repositories }));
  const pages = held.reduce(
    (sum, owner) => sum + Math.max(1, Math.ceil(Object.keys(owner.repos).length / 100)),
    0,
  );
  const times = (routes: Record<string, number>, factor: number): Array<[string, number]> =>
    Object.entries(routes).map(([key, count]) => [key, count * factor]);
  return Object.fromEntries([
    ...times(PER_RUN, 1),
    ...times(PER_ACCOUNT, accounts),
    ...times(PER_PAGE_OF_REPOSITORIES, pages),
    ...times(PER_REPOSITORY, repositories),
  ]);
}

async function planned(scale: Scale, flags: string[] = []): Promise<[CliRun, FakeState]> {
  const target = fixture(scaledConfig(scale), scaledOwners(scale));
  target.edit((state) => {
    state.savesOnExitOnly = true;
    state.holdRepositoryRequests = true;
  });
  const run = await target.run(['plan', '--format', 'json', ...flags]);
  assert.equal(run.status, 1, run.stdout.slice(0, 2000) + run.stderr);
  return [run, target.state()];
}

describe('plan at scale', { concurrency: true }, () => {
  for (const scale of [
    { accounts: 1, repositories: 10 },
    { accounts: 1, repositories: 101 },
    { accounts: 5, repositories: 10 },
  ]) {
    const name = `${scale.accounts} account(s) and ${scale.repositories} repositories`;
    test(`${name} cost a fixed number of requests each, reading nothing else twice`, async () => {
      const [run, state] = await planned(scale);

      assert.deepEqual(tally(run.requests.map(route)), budget(scale));
      const repeated = Object.entries(
        tally(run.requests.map(({ method, path, query }) => `${method} ${path}${query ?? ''}`)),
      ).filter(([, count]) => count > 1);
      assert.deepEqual(repeated, []);
      assert.ok((state.mostRepositoriesAtOnce ?? 0) <= 4);
    });
  }

  for (const [concurrency, flags] of [
    [4, []],
    [2, ['--concurrency', '2']],
  ] as const) {
    test(`at most ${concurrency} repositories and their requests are in flight`, async () => {
      const [, state] = await planned({ accounts: 1, repositories: 10 }, [...flags]);
      assert.equal(state.mostRepositoriesAtOnce, concurrency);
      assert.equal(state.mostRequestsAtOnce, concurrency * REQUESTS_PER_REPOSITORY_AT_ONCE);
    });
  }
});
