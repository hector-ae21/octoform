/**
 * Every key the recorded plans hold has exactly one owner: a registered family,
 * or an entry of the list of what has no adapter yet.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { RESOURCES } from '../src/resources/index.js';
import { claims, isAdapter, overlaps } from '../src/resources/registry.js';
import type { KeyClaim } from '../src/types/index.js';

/** Keys that no adapter owns yet. Remove an entry with the family it names. */
const NOT_MIGRATED: readonly KeyClaim[] = [
  'access.',
  'branch_protection.',
  'default_branch.',
  'ensure_branches.',
  'environments.',
  'features.',
  'files.',
  'merge.',
  'organization.',
  'properties.',
  'repo.',
  'rulesets.',
  'security.',
];

const OWNED: readonly KeyClaim[] = [
  ...RESOURCES.scopes.repository.filter(isAdapter),
  ...RESOURCES.scopes.organization.filter(isAdapter),
].flatMap((adapter) => adapter.keys);

/** The entries of a list that name something a family already owns. */
const migrated = (list: readonly KeyClaim[]): KeyClaim[] =>
  list.filter((entry) => OWNED.some((claim) => overlaps(entry, claim)));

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
    const owners = [...OWNED, ...NOT_MIGRATED].filter((claim) => claims([claim], key));
    assert.equal(owners.length, 1, `${key} is owned by ${owners.join(', ') || 'nobody'}`);
  }
});

test('the list of what is not migrated names no family that is', () => {
  assert.deepEqual(migrated(NOT_MIGRATED), []);
  assert.deepEqual(migrated(['labels.', 'milestones.title']), ['labels.', 'milestones.title']);
});

test('every entry of the list still matches a recorded key', () => {
  const keys = [...recordedKeys()];
  assert.deepEqual(
    NOT_MIGRATED.filter((entry) => !keys.some((key) => claims([entry], key))),
    [],
  );
});
