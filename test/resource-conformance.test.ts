/**
 * What every registered family has to hold to, whatever it manages. A family
 * added to the registry without an entry here fails the suite.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { toPlainChange } from '../src/config/plan-artifact.js';
import { observeResources, planResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import { claims, createRegistry, isAdapter } from '../src/resources/registry.js';
import type { Change, PolicySet, RegisteredAdapter } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeRepository } from './support/fake-github.js';
import { OPTIONS, REPOSITORY, frozen, stubClient } from './support/resource-stubs.js';

interface Case {
  /** A policy that creates, changes and removes something of this family. */
  policy: PolicySet;
  /** What the repository holds before the policy is applied. */
  repository: Partial<FakeRepository>;
  /** The same, as the listings the family asks for answer it. */
  listings: Record<string, unknown[]>;
}

const labels = [
  { name: 'bug', color: '000000', description: null },
  { name: 'maintenance', color: 'cccccc', description: null },
  { name: 'obsolete', color: 'cccccc', description: null },
];

const milestones = [
  { number: 1, title: 'Second', state: 'open', description: null },
  { number: 2, title: 'Before', state: 'open', description: null },
  { number: 3, title: 'Dropped', state: 'closed', description: null },
];

const CASES: Record<string, Case> = {
  labels: {
    policy: {
      labels: [
        { name: 'bug', color: '#FF0000', description: 'Broken' },
        { name: 'feature', color: '00ff00' },
        { name: 'chore', rename_from: ['maintenance'] },
        { name: 'obsolete', mode: 'absent' },
      ],
    },
    repository: { labels },
    listings: { 'GET /repos/{owner}/{repo}/labels': labels },
  },
  milestones: {
    policy: {
      milestones: [
        { title: 'First', description: 'The first one', due: '2030-01-31', state: 'open' },
        { title: 'Second', state: 'closed' },
        { title: 'Renamed', rename_from: ['Before'] },
        { title: 'Dropped', mode: 'absent' },
      ],
    },
    repository: { milestones },
    listings: { 'GET /repos/{owner}/{repo}/milestones': milestones },
  },
};

const adapters = RESOURCES.scopes.repository.filter(isAdapter);

test('every registered family is covered', () => {
  assert.deepEqual(
    [...adapters, ...RESOURCES.scopes.organization.filter(isAdapter)]
      .map((adapter) => adapter.id)
      .sort(),
    Object.keys(CASES).sort(),
  );
});

const alone = (adapter: RegisteredAdapter<'repository'>) =>
  createRegistry({ repository: [{ ...adapter, after: [] }], organization: [] });

async function observed(
  adapter: RegisteredAdapter<'repository'>,
  policy: PolicySet,
  listings: Record<string, unknown[]>,
): Promise<{ held: object; calls: number }> {
  const client = stubClient(listings);
  const parts = await observeResources(alone(adapter), 'repository', policy, {
    octokit: client.octokit,
    owner: 'acme',
    repo: REPOSITORY,
  });
  return { held: parts ?? {}, calls: client.calls.length };
}

const planned = (
  adapter: RegisteredAdapter<'repository'>,
  policy: PolicySet,
  held: object,
): Change[] =>
  planResources(alone(adapter), 'repository', {
    owner: 'acme',
    repo: REPOSITORY.name,
    policy,
    target: REPOSITORY,
    held,
    options: OPTIONS,
  });

for (const adapter of adapters) {
  const example = CASES[adapter.id];
  if (example === undefined) continue;

  describe(`the family ${adapter.id}`, () => {
    test('asks for nothing when the policy is silent', async () => {
      const client = stubClient();
      assert.equal(adapter.prepare({}), undefined);
      const parts = await observeResources(
        alone(adapter),
        'repository',
        {},
        { octokit: client.octokit, owner: 'acme', repo: REPOSITORY },
      );
      assert.equal(parts, undefined);
      assert.deepEqual(client.calls, []);
    });

    test('plans from its input alone, without changing it', async () => {
      const { held } = await observed(adapter, example.policy, example.listings);
      const policy = frozen(structuredClone(example.policy));
      const state = frozen(structuredClone(held));

      const first = planned(adapter, policy, state);

      assert.ok(first.length > 0, 'the example has to differ from what is there');
      assert.deepEqual(planned(adapter, policy, state), first);
    });

    test('plans only its own keys, with payloads a saved plan can carry', async () => {
      const { held } = await observed(adapter, example.policy, example.listings);

      for (const change of planned(adapter, example.policy, held)) {
        assert.ok(claims(adapter.keys, change.key), change.key);
        assert.deepEqual(
          JSON.parse(JSON.stringify(toPlainChange(change))).payload,
          change.payload,
          change.key,
        );
      }
    });

    for (const failing of [false, true]) {
      test(`answers once for each change when writes ${failing ? 'fail' : 'succeed'}`, async () => {
        const { held } = await observed(adapter, example.policy, example.listings);
        const changes = planned(adapter, example.policy, held).map(
          (change) => JSON.parse(JSON.stringify(toPlainChange(change))) as Change,
        );
        const client = stubClient({}, failing);

        const outcomes = await adapter.apply(
          { octokit: client.octokit, owner: 'acme', repo: 'thing', renamed: () => {} },
          changes,
        );

        assert.deepEqual(
          outcomes.map((outcome) => outcome.id).sort(),
          changes.map((change) => change.id).sort(),
        );
        for (const outcome of outcomes) {
          assert.equal(outcome.outcome, failing ? 'failed' : 'applied', outcome.error);
        }
        assert.equal(client.calls.length, changes.length);
      });
    }

    test('blocks, and removes nothing, when the state cannot be read', async () => {
      const { held, calls } = await observed(adapter, example.policy, {});
      assert.ok(calls > 0);
      assert.deepEqual(held, {});

      const changes = planned(adapter, example.policy, held);

      assert.ok(changes.length > 0);
      for (const change of changes) {
        assert.ok(change.blocked, change.key);
        assert.notEqual(change.operation, 'delete', change.key);
        assert.equal(change.payload, undefined, change.key);
      }
    });

    test('plans nothing a second time', async () => {
      const github = fixture(
        JSON.stringify({ version: 1, owners: { acme: { defaults: example.policy } } }),
        {
          acme: {
            id: 11,
            kind: 'org',
            settings: {},
            repos: {
              thing: {
                settings: {},
                properties: {},
                rulesets: [],
                ...structuredClone(example.repository),
              },
            },
            properties: {},
            rulesets: [],
            teams: {},
            roles: [],
          },
        },
      );

      const applied = await github.run(['apply', '--yes', '--allow-destructive']);
      assert.equal(applied.status, 0, applied.stdout + applied.stderr);
      assert.ok(applied.writes.length > 0);

      const again = await github.run(['plan', '--format', 'json']);
      const { data } = JSON.parse(again.stdout) as { data: { changes: unknown[] } };
      assert.deepEqual(data.changes, []);
      assert.equal(again.status, 0, again.stderr);
    });
  });
}
