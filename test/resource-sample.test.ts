/**
 * A family that exists only here, taken from reading to applying through the
 * same engine as the real ones, to show that adding one takes a module and a
 * registry entry.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNREADABLE } from '../src/config/sentinels.js';
import { applyResources, observeResources, planResources } from '../src/resources/engine.js';
import { labels } from '../src/resources/labels/adapter.js';
import { attempt } from '../src/resources/outcomes.js';
import { createRegistry, registered } from '../src/resources/registry.js';
import type { PolicySet, ResourceAdapter } from '../src/types/index.js';
import { OPTIONS, REPOSITORY, stubClient } from './support/resource-stubs.js';
import type { StubClient } from './support/resource-stubs.js';

interface SamplePolicy extends PolicySet {
  widgets?: string[];
}

const widgets: ResourceAdapter<'repository', string[], { widgets: string[] }, { name: string }> = {
  id: 'widgets',
  scope: 'repository',
  keys: ['widgets.'],
  after: ['labels'],
  requires: [
    {
      dependent: 'widgets.',
      requires: 'labels.shelf',
      because: 'it sits on a label that was not created',
    },
  ],
  declared: (policy: SamplePolicy) => policy.widgets,
  observe: {
    parts: ['widgets'],
    async read({ octokit, owner, repo }) {
      try {
        const found = await octokit.paginate('GET /widgets', { owner, repo: repo.name });
        return { widgets: found as string[] };
      } catch {
        return { widgets: UNREADABLE };
      }
    },
  },
  plan({ declared, observed }) {
    const existing = observed.widgets;
    if (existing === UNREADABLE) {
      return declared.map((name) => ({
        key: `widgets.${name}`,
        from: UNREADABLE,
        to: name,
        blocked: 'could not read the widgets',
      }));
    }
    return declared
      .filter((name) => !existing.includes(name))
      .map((name) => ({ key: `widgets.${name}`, from: null, to: name, payload: { name } }));
  },
  async apply({ octokit, repo }, changes) {
    return Promise.all(
      changes.map((change) =>
        attempt(change, () =>
          octokit.request('POST /widgets', { repo, name: change.payload?.name }),
        ),
      ),
    );
  },
};

const registry = createRegistry({
  repository: [registered(widgets), registered(labels)],
  organization: [],
});

const policy: SamplePolicy = { widgets: ['dial', 'knob'], labels: [{ name: 'shelf' }] };

async function run(write: StubClient) {
  const read = stubClient({ 'GET /widgets': ['knob'], 'GET /repos/{owner}/{repo}/labels': [] });
  const held = await observeResources(registry, 'repository', policy, {
    octokit: read.octokit,
    owner: 'acme',
    repo: REPOSITORY,
  });
  const changes = planResources(registry, 'repository', {
    owner: 'acme',
    repo: REPOSITORY.name,
    policy,
    target: REPOSITORY,
    held: held ?? {},
    options: OPTIONS,
  });
  const results = await applyResources(
    registry,
    'repository',
    {
      repo: REPOSITORY.name,
      write: (state) => ({
        octokit: write.octokit,
        owner: 'acme',
        repo: state.repo,
        renamed: (name) => state.renamed(name),
      }),
    },
    changes,
  );
  return { changes, results };
}

test('a new family is read, planned after what it depends on, and applied', async () => {
  const write = stubClient();

  const { changes, results } = await run(write);

  assert.deepEqual(
    changes.map((change) => [change.id, change.prerequisites]),
    [
      ['acme/thing#labels.shelf', []],
      ['acme/thing#widgets.dial', ['acme/thing#labels.shelf']],
    ],
  );
  assert.deepEqual(
    write.calls.map((call) => call.route),
    ['POST /repos/{owner}/{repo}/labels', 'POST /widgets'],
  );
  assert.deepEqual(
    results.map((result) => result.outcome),
    ['applied', 'applied'],
  );
});

test('a new family is blocked when what it depends on fails', async () => {
  const write = stubClient({}, true);

  const { results } = await run(write);

  assert.deepEqual(
    results.map((result) => [result.key, result.outcome]),
    [
      ['labels.shelf', 'failed'],
      ['widgets.dial', 'blocked'],
    ],
  );
  assert.equal(results[1]?.error, 'not attempted: it sits on a label that was not created');
  assert.equal(write.calls.length, 1);
});
