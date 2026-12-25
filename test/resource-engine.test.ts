/** What the registry refuses, and what the engine guarantees of any family. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { UNREADABLE } from '../src/config/sentinels.js';
import {
  applyAcrossRepositories,
  applyResources,
  observeResources,
  planResources,
  separateShared,
} from '../src/resources/engine.js';
import { createRegistry, registered } from '../src/resources/registry.js';
import type {
  Change,
  ChangeOutcome,
  RegisteredAdapter,
  ResourceAdapter,
} from '../src/types/index.js';
import { OPTIONS, REPOSITORY, stubClient } from './support/resource-stubs.js';

type Adapter = ResourceAdapter<'repository', true, { seen: string }, unknown>;

function family(id: string, over: Partial<Adapter> = {}): RegisteredAdapter<'repository'> {
  return registered<'repository', true, { seen: string }, unknown>({
    id,
    scope: 'repository',
    keys: [`${id}.`],
    after: [],
    requires: [],
    declared: () => true,
    observe: { parts: ['seen'], read: async () => ({ seen: UNREADABLE }) },
    plan: () => [],
    apply: async (_context, changes) =>
      changes.map((change) => ({ id: change.id, outcome: 'applied' })),
    ...over,
  });
}

const registry = (...repository: Array<RegisteredAdapter<'repository'>>) =>
  createRegistry({ repository, organization: [] });

const names = (entries: ReadonlyArray<RegisteredAdapter<'repository'>>): string[] =>
  entries.map((entry) => entry.id);

describe('the registry', () => {
  test('refuses an id listed twice', () => {
    assert.throws(() => registry(family('a'), family('a', { keys: ['b.'] })), /"a" twice/u);
  });

  for (const [first, second] of [
    ['a.name', 'a.name'],
    ['a.', 'a.name'],
    ['a.name', 'a.'],
    ['a.', 'a.b.'],
  ] as const) {
    test(`refuses ${first} and ${second} under two owners`, () => {
      assert.throws(
        () => registry(family('one', { keys: [first] }), family('two', { keys: [second] })),
        /both own the key/u,
      );
    });
  }

  test('lets two families own keys that only look alike', () => {
    registry(family('one', { keys: ['a.name'] }), family('two', { keys: ['a.names'] }));
  });

  test('refuses an unknown name in after, and a cycle', () => {
    assert.throws(() => registry(family('a', { after: ['b'] })), /"b", which is not registered/u);
    assert.throws(
      () => registry(family('a', { after: ['b'] }), family('b', { after: ['a'] })),
      /wait for each other/u,
    );
  });

  test('keeps the listed order, moving a family only as far as after requires', () => {
    const build = () =>
      registry(family('a', { after: ['c'] }), family('b'), family('c'), family('d'));

    assert.deepEqual(names(build().scopes.repository), ['b', 'c', 'a', 'd']);
    assert.deepEqual(names(build().scopes.repository), names(build().scopes.repository));
  });
});

const change = (key: string, prerequisites: string[] = []): Change => ({
  id: `acme/thing#${key}`,
  owner: 'acme',
  repo: 'thing',
  key,
  operation: 'update',
  risk: 'normal',
  prerequisites: prerequisites.map((held) => `acme/thing#${held}`),
  from: 'old',
  to: 'new',
});

const apply = (entries: Array<RegisteredAdapter<'repository'>>, changes: Change[]) => {
  const client = stubClient();
  return applyResources(
    registry(...entries),
    'repository',
    {
      repo: 'thing',
      write: (run) => ({
        octokit: client.octokit,
        owner: 'acme',
        repo: run.repo,
        renamed: (name) => run.renamed(name),
      }),
    },
    changes,
  );
};

describe('the engine answers once for each change', () => {
  const changes = [change('a.one'), change('a.two')];
  const summary = async (answer: Adapter['apply']) =>
    (await apply([family('a', { apply: answer })], changes)).map((result) => [
      result.key,
      result.outcome,
      result.error,
    ]);
  const silent =
    'no outcome was reported for this change, so it cannot be assumed to have happened';

  test('when the adapter throws', async () => {
    assert.deepEqual(
      await summary(async () => {
        throw new Error('broke');
      }),
      [
        ['a.one', 'failed', 'broke'],
        ['a.two', 'failed', 'broke'],
      ],
    );
  });

  test('when it reports too few', async () => {
    assert.deepEqual(await summary(async () => [{ id: 'acme/thing#a.one', outcome: 'applied' }]), [
      ['a.one', 'applied', undefined],
      ['a.two', 'failed', silent],
    ]);
  });

  test('when it reports a change it was not given, or one twice', async () => {
    const reported: ChangeOutcome[] = [
      { id: 'acme/thing#other', outcome: 'applied' },
      { id: 'acme/thing#a.one', outcome: 'applied' },
      { id: 'acme/thing#a.one', outcome: 'failed', error: 'second thoughts' },
      { id: 'acme/thing#a.two', outcome: 'applied' },
    ];

    assert.deepEqual(await summary(async () => reported), [
      ['a.one', 'failed', 'second thoughts'],
      ['a.two', 'applied', undefined],
    ]);
  });
});

describe('the order of an apply', () => {
  const sent: string[][] = [];
  const recording = (id: string, failing: string[] = []) =>
    family(id, {
      apply: async (_context, changes) => {
        sent.push(changes.map((held) => held.key));
        return changes.map((held) => ({
          id: held.id,
          outcome: failing.includes(held.key) ? 'failed' : 'applied',
        }));
      },
    });

  test('hands a change over only after what it waits for in its own family', async () => {
    sent.length = 0;
    const results = await apply(
      [recording('a', ['a.parent'])],
      [change('a.parent'), change('a.other'), change('a.child', ['a.parent']), change('a.last')],
    );

    assert.deepEqual(sent, [['a.parent', 'a.other'], ['a.last']]);
    assert.deepEqual(
      results.map((result) => [result.key, result.outcome]),
      [
        ['a.parent', 'failed'],
        ['a.other', 'applied'],
        ['a.child', 'blocked'],
        ['a.last', 'applied'],
      ],
    );
  });

  test('holds a change back until a later family has run', async () => {
    sent.length = 0;
    await apply(
      [recording('a'), recording('b')],
      [change('a.first'), change('a.last', ['b.one']), change('b.one')],
    );

    assert.deepEqual(sent, [['a.first'], ['b.one'], ['a.last']]);
  });

  test('holds a change back for as many rounds as its prerequisites take', async () => {
    sent.length = 0;
    await apply(
      [recording('a'), recording('b'), recording('c'), recording('d')],
      [
        change('a.one', ['b.one']),
        change('b.one', ['c.one']),
        change('c.one', ['d.one']),
        change('d.one'),
      ],
    );

    assert.deepEqual(sent, [['d.one'], ['c.one'], ['b.one'], ['a.one']]);
  });

  test('gives later families the name an earlier one renamed the repository to', async () => {
    let seen = '';
    await apply(
      [
        family('a', {
          apply: async (context, changes) => {
            context.renamed('renamed');
            return changes.map((held) => ({ id: held.id, outcome: 'applied' }));
          },
        }),
        family('b', {
          apply: async (context, changes) => {
            seen = context.repo;
            return changes.map((held) => ({ id: held.id, outcome: 'applied' }));
          },
        }),
      ],
      [change('a.one'), change('b.one')],
    );

    assert.equal(seen, 'renamed');
  });
});

describe('reading and planning', () => {
  const subject = {
    owner: 'acme',
    repo: 'thing',
    policy: {},
    target: REPOSITORY,
    held: {},
    options: OPTIONS,
  };

  test('an unreadable part is left out of the observed state and reaches the plan', async () => {
    let received: unknown;
    const adapter = family('a', {
      plan: ({ observed }) => {
        received = observed.seen;
        return [];
      },
    });
    const parts = await observeResources(
      registry(adapter),
      'repository',
      {},
      { octokit: stubClient().octokit, owner: 'acme', repo: REPOSITORY },
    );
    planResources(registry(adapter), 'repository', subject);

    assert.deepEqual(parts, {});
    assert.equal(received, UNREADABLE);
  });

  test('a key that is not the family’s own is refused', () => {
    const adapter = family('a', { plan: () => [{ key: 'b.one', from: null, to: 'x' }] });

    assert.throws(
      () => planResources(registry(adapter), 'repository', subject),
      /"a" planned "b.one"/u,
    );
  });

  test('a proposal can wait for another change of the same plan', () => {
    const adapter = family('a', {
      plan: () => [
        { key: 'a.parent', from: null, to: 'x' },
        { key: 'a.child', from: null, to: 'y', waitsFor: ['a.parent', 'a.missing'] },
      ],
    });

    const [, child] = planResources(registry(adapter), 'repository', subject);

    assert.deepEqual(child?.prerequisites, ['acme/thing#a.parent']);
    assert.equal('waitsFor' in (child ?? {}), false);
  });
});

describe('what a family may state besides', () => {
  const inRepository = (repo: string, key: string, prerequisites: string[] = []): Change => ({
    ...change(key),
    id: `acme/${repo}#${key}`,
    repo,
    prerequisites,
  });
  const context = () => ({ octokit: stubClient().octokit, owner: 'acme' });

  test('its write order decides how its changes are handed over', async () => {
    const handed: string[] = [];
    const adapter = family('a', {
      sequence: (changes) => [...changes].reverse(),
      apply: async (_context, changes) => {
        handed.push(...changes.map((held) => held.key));
        return changes.map((held) => ({ id: held.id, outcome: 'applied' }));
      },
    });

    await apply([adapter], [change('a.one'), change('a.two')]);

    assert.deepEqual(handed, ['a.two', 'a.one']);
  });

  test('nothing to ask leaves no observed state behind', async () => {
    const adapter = family('a', {
      observe: { parts: ['seen'], read: async () => undefined },
    });

    const parts = await observeResources(
      registry(adapter),
      'repository',
      {},
      { ...context(), repo: REPOSITORY },
    );

    assert.equal(parts, undefined);
  });

  test('only a family with an owner-wide step shares, and only what nothing waits on', () => {
    const shared = family('a', { applyAcrossRepositories: async () => [] });
    const changes = [
      inRepository('one', 'a.free'),
      inRepository('one', 'b.own'),
      inRepository('two', 'a.waiting', ['acme/two#b.own']),
      inRepository('two', 'b.own'),
      inRepository('three', 'a.awaited'),
      inRepository('three', 'b.after', ['acme/three#a.awaited']),
    ];

    const split = separateShared(registry(shared, family('b')), changes);

    assert.deepEqual(
      split.shared.map((held) => held.id),
      ['acme/one#a.free'],
    );
    assert.equal(split.sequential.length, 5);
  });

  for (const [when, step] of [
    ['answers for none', async () => []],
    [
      'throws',
      async () => {
        throw new Error('no');
      },
    ],
  ] as const) {
    test(`an owner-wide step that ${when} still leaves one outcome for each`, async () => {
      const changes = [inRepository('one', 'a.x'), inRepository('two', 'a.x')];

      const results = await applyAcrossRepositories(
        registry(family('a', { applyAcrossRepositories: step })),
        context(),
        changes,
      );

      assert.deepEqual(
        results.map((result) => [result.id, result.outcome]),
        changes.map((held) => [held.id, 'failed']),
      );
    });
  }
});
