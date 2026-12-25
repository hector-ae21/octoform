/** Which stored rulesets a declaration is matched with, and that applying one settles it. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

function organization(
  rulesets: Array<Record<string, unknown>> = [],
  repositoryRulesets: Array<Record<string, unknown>> = [],
): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: {
      alpha: {
        settings: { default_branch: 'main' },
        properties: {},
        rulesets: repositoryRulesets,
      },
    },
    properties: {},
    rulesets,
    teams: {},
    roles: [],
  };
}

const named = (id: number, name: string, source_type?: string): Record<string, unknown> => ({
  id,
  name,
  ...(source_type === undefined ? {} : { source_type }),
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
  rules: [{ type: 'deletion' }],
});

interface Planned {
  key: string;
  from: unknown;
  blocked?: string;
}

function planned(run: CliRun): Planned[] {
  const { owners } = JSON.parse(run.stdout) as {
    owners: Array<{ result: { changes: Planned[]; blocked: Planned[] } }>;
  };
  return owners.flatMap(({ result }) => [...result.changes, ...result.blocked]);
}

const repositoryConfig = `version: 1
owners:
  acme:
    defaults:
      rulesets: [{ name: main, target_branches: [main], block_deletion: true }]
`;

test('an organization ruleset is not taken for a repository ruleset of the same name', async () => {
  const target = fixture(repositoryConfig, { acme: organization([named(7, 'main')]) });

  const run = await target.run(['plan', '--format', 'json']);

  assert.deepEqual(
    planned(run).map(({ key, from }) => ({ key, from })),
    [{ key: 'rulesets.main', from: null }],
  );
  const listing = run.requests.find(({ path }) => path === '/repos/acme/alpha/rulesets');
  assert.match(String(listing?.query), /includes_parents=false/u);
  assert.ok(run.requests.every(({ path }) => path !== '/repos/acme/alpha/rulesets/7'));
});

test('a listed ruleset that belongs to a parent is neither matched nor fetched', async () => {
  const target = fixture(repositoryConfig, {
    acme: organization([], [named(8, 'main', 'Enterprise'), named(9, 'main', 'Organization')]),
  });

  const run = await target.run(['plan', '--format', 'json']);

  assert.deepEqual(
    planned(run).map(({ key, from }) => ({ key, from })),
    [{ key: 'rulesets.main', from: null }],
  );
  assert.ok(run.requests.every(({ path }) => !/\/rulesets\/[89]$/u.test(path)));
});

test('an enterprise ruleset is not taken for an organization ruleset of the same name', async () => {
  const config = `version: 1
owners:
  acme:
    organization:
      rulesets:
        - name: main
          target_branches: [main]
          repositories: { include: ['~ALL'] }
          block_deletion: true
`;
  const target = fixture(config, { acme: organization([named(8, 'main', 'Enterprise')]) });

  const run = await target.run(['plan', '--format', 'json']);

  assert.deepEqual(
    planned(run).map(({ key, from }) => ({ key, from })),
    [{ key: 'organization.rulesets.main', from: null }],
  );
  assert.ok(run.requests.every(({ path }) => path !== '/orgs/acme/rulesets/8'));
});

const BRANCH_REFS = ['main', 'refs/heads/main', 'release/*', 'refs/heads/release/**/*'];
const TAG_REFS = ['v1', 'refs/tags/v1', 'v*', 'refs/tags/v*.x'];

function spellings(): string[] {
  const rulesets: string[] = [];
  const add = (target: 'branches' | 'tags', include: string, exclude: string): void => {
    rulesets.push(
      `{ name: r${rulesets.length}, target_${target}: ['${include}'], exclude: ['${exclude}'], block_deletion: true }`,
    );
  };
  for (const ref of [...BRANCH_REFS, '~DEFAULT_BRANCH']) {
    add('branches', ref, 'refs/heads/kept');
    add('branches', '~ALL', ref);
  }
  for (const ref of TAG_REFS) {
    add('tags', ref, 'kept');
    add('tags', '~ALL', ref);
  }
  return rulesets;
}

test('every spelling of a ref plans nothing once it has been applied', async () => {
  const repositoryRulesets = spellings().join('\n        - ');
  const organizationRulesets = spellings()
    .map((ruleset) => ruleset.replace(' }', ", repositories: { include: ['~ALL'] } }"))
    .join('\n        - ');
  const config = `version: 1
owners:
  acme:
    organization:
      rulesets:
        - ${organizationRulesets}
    defaults:
      rulesets:
        - ${repositoryRulesets}
`;
  const target = fixture(config, { acme: organization() });

  const applied = await target.run(['apply', '--yes']);
  assert.equal(applied.status, 0, applied.stderr + applied.stdout);
  assert.equal(applied.writes.length, spellings().length * 2);

  const again = await target.run(['plan', '--format', 'json']);
  assert.deepEqual(planned(again), []);
});
