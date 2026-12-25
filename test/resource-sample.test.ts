/**
 * A family that exists only here, taken from reading to applying through the
 * same engine as the real ones, to show that adding one takes a module and a
 * registry entry.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNREADABLE } from '../src/config/sentinels.js';
import {
  applyOwner,
  applyResources,
  linkToOrganization,
  observeResources,
  planResources,
} from '../src/resources/engine.js';
import { labels } from '../src/resources/labels/adapter.js';
import { attempt } from '../src/resources/outcomes.js';
import { createRegistry, registered } from '../src/resources/registry.js';
import type { Change, PolicySet, ResourceAdapter } from '../src/types/index.js';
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
        blockedCode: 'read.incomplete' as const,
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

/** An organization family, and repository families that wait for its changes. */
const catalogue: ResourceAdapter<'organization', string[], object, unknown> = {
  id: 'catalogue',
  scope: 'organization',
  keys: ['organization.catalogue.'],
  after: [],
  requires: [],
  declared: () => undefined,
  observe: { parts: [], read: async () => ({}) },
  plan: () => [],
  async apply({ octokit, owner }, changes) {
    return Promise.all(
      changes.map((change) =>
        attempt(change, () =>
          octokit.request('POST /catalogue', { org: owner, name: change.to as string }),
        ),
      ),
    );
  },
};

const gadgets: ResourceAdapter<'repository', string[], object, unknown> = {
  id: 'gadgets',
  scope: 'repository',
  keys: ['gadgets.'],
  after: [],
  requires: [
    {
      dependent: 'gadgets.',
      requires: 'organization.catalogue.',
      because: 'the organization does not list it',
    },
  ],
  declared: () => undefined,
  observe: { parts: [], read: async () => ({}) },
  plan: () => [],
  async apply({ octokit, repo }, changes) {
    return Promise.all(
      changes.map((change) =>
        attempt(change, () =>
          octokit.request('POST /gadgets', { repo, name: change.to as string }),
        ),
      ),
    );
  },
};

const owned = createRegistry({
  repository: [registered(gadgets)],
  organization: [registered(catalogue)],
});

const ownedChange = (key: string, to: string, repo?: string): Change => ({
  id: repo === undefined ? `acme#${key}` : `acme/${repo}#${key}`,
  owner: 'acme',
  ...(repo === undefined ? {} : { repo }),
  key,
  operation: 'create',
  risk: 'normal',
  prerequisites: [],
  from: null,
  to,
});

const listed = ownedChange('organization.catalogue.dial', 'dial');
const own = [
  ownedChange('gadgets.dial', 'dial', 'thing'),
  ownedChange('gadgets.knob', 'knob', 'thing'),
];

test('a repository change waits for the organization change its family requires', () => {
  const linked = linkToOrganization(owned, [listed], own);

  assert.deepEqual(
    linked.map((change) => change.prerequisites),
    [['acme#organization.catalogue.dial'], []],
  );
  assert.equal(linked[1], own[1]);
  assert.deepEqual(linkToOrganization(owned, [], own), own);
});

for (const failing of [false, true]) {
  test(`an owner is applied organization first, and a repository change ${failing ? 'is blocked when what it waits for failed' : 'follows'}`, async () => {
    const write = stubClient({}, failing);
    const changes = [...linkToOrganization(owned, [listed], own), listed];

    const results = await applyOwner(owned, { octokit: write.octokit, owner: 'acme' }, changes);

    assert.deepEqual(
      write.calls.map((call) => call.route),
      failing
        ? ['POST /catalogue', 'POST /gadgets']
        : ['POST /catalogue', 'POST /gadgets', 'POST /gadgets'],
    );
    assert.deepEqual(
      results.map((result) => [result.key, result.outcome, result.error]),
      failing
        ? [
            ['organization.catalogue.dial', 'failed', '403: refused'],
            ['gadgets.dial', 'blocked', 'not attempted: the organization does not list it'],
            ['gadgets.knob', 'failed', '403: refused'],
          ]
        : [
            ['organization.catalogue.dial', 'applied', undefined],
            ['gadgets.dial', 'applied', undefined],
            ['gadgets.knob', 'applied', undefined],
          ],
    );
  });
}

test('a change that waits for one that is not attempted is not sent either', async () => {
  const write = stubClient();
  const waiting = { ...listed, prerequisites: ['acme#organization.catalogue.absent'] };
  const stranded = {
    ...ownedChange('gadgets.lever', 'lever', 'thing'),
    prerequisites: ['acme/thing#gadgets.absent'],
  };
  const changes = [waiting, ...linkToOrganization(owned, [waiting], own), stranded];

  const results = await applyOwner(owned, { octokit: write.octokit, owner: 'acme' }, changes, {
    failed: new Set(['acme#organization.catalogue.absent', 'acme/thing#gadgets.absent']),
  });

  assert.deepEqual(
    write.calls.map((call) => call.params.name),
    ['knob'],
  );
  assert.deepEqual(
    results.map((result) => result.outcome),
    ['blocked', 'blocked', 'applied', 'blocked'],
  );
});

test('a change shared across repositories is not sent when what it waits for failed', async () => {
  const sent: string[] = [];
  const sharing = createRegistry({
    repository: [
      registered({
        ...gadgets,
        applyAcrossRepositories: async (_context, changes) =>
          changes.map((change) => {
            sent.push(change.key);
            return { ...change, outcome: 'applied' as const };
          }),
      }),
    ],
    organization: [registered(catalogue)],
  });
  const write = stubClient({}, true);

  const results = await applyOwner(sharing, { octokit: write.octokit, owner: 'acme' }, [
    listed,
    ...linkToOrganization(sharing, [listed], own),
  ]);

  assert.deepEqual(sent, ['gadgets.knob']);
  assert.deepEqual(
    results.map((result) => result.outcome),
    ['failed', 'blocked', 'applied'],
  );
});

test('linking to the organization keeps what a change already waits for', () => {
  const after = { ...own[0]!, prerequisites: ['acme/thing#gadgets.knob'] };

  const [linked] = linkToOrganization(owned, [listed], [after]);

  assert.deepEqual(linked?.prerequisites, ['acme/thing#gadgets.knob', listed.id]);
});
