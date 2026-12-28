/** How much runs at once, and in what order the results come back. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mapWithConcurrency } from '../src/core/concurrency.js';
import { fixture } from './support/cli-harness.js';

/** Let everything already queued run. */
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test('mapWithConcurrency reaches its limit, never exceeds it and keeps the order of the results', async () => {
  let running = 0;
  let most = 0;
  const finished: number[] = [];

  const results = await mapWithConcurrency([5, 4, 3, 2, 1, 0, 2], 3, async (turns, index) => {
    most = Math.max(most, ++running);
    for (let i = 0; i < turns; i++) await turn();
    running--;
    finished.push(index);
    return `${index}:${turns}`;
  });

  assert.equal(most, 3);
  assert.notDeepEqual(finished, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(results, ['0:5', '1:4', '2:3', '3:2', '4:1', '5:0', '6:2']);
});

test('mapWithConcurrency does every item whatever the limit', async () => {
  for (const limit of [Number.NaN, 0, -1, 0.5, Number.POSITIVE_INFINITY]) {
    const results = await mapWithConcurrency([1, 2, 3], limit, async (item) => item * 2);
    assert.deepEqual(results, [2, 4, 6], String(limit));
  }
});

/** The most repositories a `plan` was asking GitHub about at the same time. */
async function atOnce(flags: string[]): Promise<number | undefined> {
  const names = Array.from({ length: 10 }, (_, index) => `repo-${index}`);
  const target = fixture(
    'version: 1\nowners:\n  acme:\n    defaults: { features: { wiki: false } }\n',
    {
      acme: {
        id: 11,
        kind: 'org',
        settings: {},
        repos: Object.fromEntries(
          names.map((name) => [
            name,
            { settings: { has_wiki: true }, properties: {}, rulesets: [] },
          ]),
        ),
        properties: {},
        rulesets: [],
        teams: {},
        roles: [],
      },
    },
  );
  target.edit((state) => {
    state.holdRepositoryRequests = true;
  });

  const run = await target.run(['plan', ...flags]);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  return target.state().mostRepositoriesAtOnce;
}

describe('plan --concurrency', { concurrency: true }, () => {
  test('plan reads four repositories at a time when --concurrency is not given', async () => {
    assert.equal(await atOnce([]), 4);
  });

  test('plan reads no more repositories at a time than --concurrency says', async () => {
    assert.equal(await atOnce(['--concurrency', '2']), 2);
  });
});
