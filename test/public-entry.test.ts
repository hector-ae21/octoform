/** The programmatic entry point, loaded as a consumer of the library loads it. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as entry from '../src/index.js';
import { RateLimitError, StoppedError } from '../src/transports/errors.js';

test('the entry point exposes what a script needs to load and plan a policy', () => {
  for (const name of ['loadConfig', 'resolvePolicy', 'createClient', 'planRepo', 'plan', 'apply']) {
    assert.equal(typeof (entry as Record<string, unknown>)[name], 'function', name);
  }
  for (const [name, value] of Object.entries(entry)) assert.notEqual(value, undefined, name);
});

test('the entry point exposes the errors that stop a run', () => {
  const exposed = entry as Record<string, unknown>;
  assert.equal(exposed['StoppedError'], StoppedError);
  assert.equal(exposed['RateLimitError'], RateLimitError);
});

test('the library refuses a concurrency that is not a positive integer', async () => {
  const octokit = entry.createClient('unused-token');
  const scope = { owner: 'acme' } as Parameters<typeof entry.plan>[1];
  const refused = {
    code: 'usage.invalid-value',
    message: /"concurrency" must be a positive integer/,
  };
  for (const concurrency of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const options = { concurrency };
    await assert.rejects(entry.plan(octokit, scope, options), refused);
    await assert.rejects(entry.apply(octokit, scope, options), refused);
    await assert.rejects(entry.savePlan(octokit, 'absent.yml', 'plan.json', options), refused);
    await assert.rejects(
      entry.applySavedPlan(octokit, 'absent.json', { yes: true, concurrency }),
      refused,
    );
  }
});
