/**
 * The registered families, the accepted configuration shape and the capability
 * register describe the same settings. Each is held to the other two, so that a
 * family added to one of them cannot be forgotten in another.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { OWNER_BLOCK, POLICY_SET } from '../src/config/shape.js';
import { RESOURCES } from '../src/resources/index.js';
import { claims } from '../src/resources/registry.js';
import type { KeyClaim, ObjectShape, ResourceScope } from '../src/types/index.js';

interface RegisterCapability {
  id: string;
  configPaths: string[];
  writeRoutes: string[];
  writeMutations: string[];
  writePermissions: string[];
}

const register = JSON.parse(
  readFileSync(resolve(process.cwd(), 'reference/capabilities.config.json'), 'utf8'),
) as { capabilities: RegisterCapability[] };

/** The shape of the organization block of an owner. */
function organizationPolicy(): ObjectShape {
  const shape = OWNER_BLOCK.fields.organization?.shape;
  assert.ok(shape?.kind === 'object', 'an owner has no organization block');
  return shape.of();
}

const SCOPES: ReadonlyArray<{ scope: ResourceScope; shape: ObjectShape; prefix: string }> = [
  { scope: 'repository', shape: POLICY_SET, prefix: '' },
  { scope: 'organization', shape: organizationPolicy(), prefix: 'organization.' },
];

/**
 * Plan keys that are not spelled as the configuration path they come from.
 * Membership is declared inside each team and planned under a key of its own,
 * one for each person.
 */
const PLAN_KEY_PATHS: Readonly<Record<KeyClaim, string>> = {
  'organization.membership.': 'organization.teams.*.membership',
};

/**
 * Accepted fields that are not desired state, so no family owns them.
 * `policies` names fragments of the configuration to fold in, and `manage`
 * switches planning of a repository off altogether.
 */
const NOT_DESIRED_STATE: readonly string[] = ['policies', 'manage'];

/**
 * Capability paths that no family owns, because none of them is a setting that
 * is planned: `owner`, `repos` and `exclude.repos` choose what a run covers,
 * `audit` states expectations that are only reported, and `classify`, `types`
 * and `repos.*.type` decide which policy reaches a repository. The property
 * that records a type is written by `properties sync`, outside a plan.
 */
const NOT_PLANNED_PATHS: readonly string[] = [
  'owner',
  'repos',
  'exclude.repos',
  'audit',
  'classify',
  'classify.property',
  'types',
  'repos.*.type',
];

const families = [...RESOURCES.scopes.repository, ...RESOURCES.scopes.organization];

const configurationPath = (claim: KeyClaim): string =>
  PLAN_KEY_PATHS[claim] ?? claim.replace(/\.$/, '');

/** Whether a claim owns a configuration path. */
function covers(claim: KeyClaim, path: string): boolean {
  const claimed = configurationPath(claim);
  return claims([claim.endsWith('.') ? `${claimed}.` : claimed], path) || path === claimed;
}

/** Every setting an object accepts, looking inside objects but not inside collections. */
function acceptedFields(shape: ObjectShape, prefix: string): string[] {
  return Object.entries(shape.fields).flatMap(([name, field]) =>
    field.shape.kind === 'object'
      ? acceptedFields(field.shape.of(), `${prefix}${name}.`)
      : [`${prefix}${name}`],
  );
}

/** Whether a shape has the field at a path, where `*` stands for any key of a map. */
function accepts(shape: ObjectShape, [name = '', ...rest]: readonly string[]): boolean {
  const field = shape.fields[name];
  if (field === undefined) return false;
  if (rest.length === 0) return true;
  if (rest[0] === '*') {
    if (field.shape.kind !== 'map') return false;
    const value = field.shape.of();
    return value.kind === 'object' && accepts(value.of(), rest.slice(1));
  }
  return field.shape.kind === 'object' && accepts(field.shape.of(), rest);
}

const capabilityPaths = (capability: RegisterCapability): string[] =>
  capability.configPaths.map((path) => path.replaceAll('[]', ''));

for (const { scope, shape, prefix } of SCOPES) {
  test(`every ${scope} field the configuration accepts has exactly one owning family`, () => {
    for (const path of acceptedFields(shape, prefix)) {
      if (NOT_DESIRED_STATE.includes(path)) continue;
      const owners = RESOURCES.scopes[scope]
        .filter((family) => family.keys.some((claim) => covers(claim, path)))
        .map((family) => family.id);

      assert.equal(owners.length, 1, `${path} is owned by ${owners.join(', ') || 'no family'}`);
    }
  });

  test(`every ${scope} claim is a field the configuration accepts`, () => {
    for (const family of RESOURCES.scopes[scope]) {
      for (const claim of family.keys) {
        const path = configurationPath(claim);

        assert.ok(
          path.startsWith(prefix) && accepts(shape, path.slice(prefix.length).split('.')),
          `${family.id} claims "${claim}", and the configuration has no ${path}`,
        );
      }
    }
  });
}

test('the fields that are not desired state are still accepted', () => {
  const accepted = SCOPES.flatMap(({ shape, prefix }) => acceptedFields(shape, prefix));

  assert.deepEqual(
    NOT_DESIRED_STATE.filter((path) => !accepted.includes(path)),
    [],
  );
});

test('every translated plan key is still claimed', () => {
  const claimed = families.flatMap((family) => family.keys);

  assert.deepEqual(
    Object.keys(PLAN_KEY_PATHS).filter((claim) => !claimed.includes(claim)),
    [],
  );
});

test('every claim has a capability that states how it is written', () => {
  for (const family of families) {
    for (const claim of family.keys) {
      const covering = register.capabilities.filter((capability) =>
        capabilityPaths(capability).some((path) => covers(claim, path)),
      );

      assert.ok(
        covering.some(
          (capability) =>
            capability.writeRoutes.length + capability.writeMutations.length > 0 &&
            capability.writePermissions.length > 0,
        ),
        `${family.id} claims "${claim}", and no capability for it states writes and their permissions`,
      );
    }
  }
});

test('every capability path belongs to a family, or says why not', () => {
  const unowned = register.capabilities
    .flatMap(capabilityPaths)
    .filter((path) => !families.some((family) => family.keys.some((claim) => covers(claim, path))));

  assert.deepEqual([...new Set(unowned)].sort(), [...NOT_PLANNED_PATHS].sort());
});
