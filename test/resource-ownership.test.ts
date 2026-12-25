/**
 * Every key the recorded plans hold has exactly one owner among the registered
 * families.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { RESOURCES } from '../src/resources/index.js';
import { claims } from '../src/resources/registry.js';
import type { KeyClaim } from '../src/types/index.js';

const OWNED: readonly KeyClaim[] = [
  ...RESOURCES.scopes.repository,
  ...RESOURCES.scopes.organization,
].flatMap((adapter) => adapter.keys);

function recordedKeys(): Set<string> {
  const root = join(process.cwd(), 'test', 'golden');
  const keys = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    const held = value as Record<string, unknown>;
    if (typeof held.key === 'string' && typeof held.id === 'string') keys.add(held.key);
    Object.values(held).forEach(collect);
  };
  for (const scenario of readdirSync(root)) {
    for (const file of ['plan.json', 'replan.json']) {
      collect(JSON.parse(readFileSync(join(root, scenario, file), 'utf8')));
    }
  }
  return keys;
}

test('every recorded plan key has exactly one owner', () => {
  const keys = recordedKeys();
  assert.ok(keys.size > 50, 'the recorded plans were not found');

  for (const key of keys) {
    const owners = OWNED.filter((claim) => claims([claim], key));
    assert.equal(owners.length, 1, `${key} is owned by ${owners.join(', ') || 'nobody'}`);
  }
});
