/** The programmatic entry point, loaded as a consumer of the library loads it. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as entry from '../src/index.js';

test('the entry point exposes what a script needs to load and plan a policy', () => {
  for (const name of ['loadConfig', 'resolvePolicy', 'createClient', 'planRepo', 'plan', 'apply']) {
    assert.equal(typeof (entry as Record<string, unknown>)[name], 'function', name);
  }
  for (const [name, value] of Object.entries(entry)) assert.notEqual(value, undefined, name);
});
