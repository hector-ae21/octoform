import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { CLI_CONTRACT, renderUsage } from '../src/cli-contract.js';
import { PRECEDENCE, collectionSemantics } from '../src/config/shape.js';
import { CONFIG_VERSION } from '../src/config/resolve.js';

type JsonSchema = {
  $id: string;
  $schema: string;
  $ref: string;
  definitions: Record<
    string,
    {
      additionalProperties?: boolean;
      properties?: Record<string, unknown>;
      required?: string[];
    }
  >;
};

type CapabilityRegister = {
  schemaVersion: number;
  productVersion: string;
  capabilities: Array<{
    id: string;
    readRoutes: string[];
    writeRoutes: string[];
    readPermissions: string[];
    writePermissions: string[];
  }>;
};

type PermissionRegister = {
  schemaVersion: number;
  productVersion: string;
  profiles: Array<{ id: string }>;
  operations: Array<{
    route: string;
    capabilityIds: string[];
    permissionProfiles: string[];
  }>;
};

const root = process.cwd();
const packageMetadata = readJson<{ version: string }>('package.json');
const releaseReferenceNames = [
  'api.json',
  'capabilities.json',
  'cli-output.schema.json',
  'cli.json',
  'config-model.json',
  'config.schema.json',
  'github-api-surface.json',
  'permissions.json',
  'plan-artifact.schema.json',
] as const;

test('the CLI manifest is the exact runtime help contract', () => {
  const manifest = readJson<Record<string, unknown>>('reference/cli.json');
  const { productVersion, ...contract } = manifest;
  assert.equal(productVersion, packageMetadata.version);
  assert.deepEqual(contract, CLI_CONTRACT);

  const usage = renderUsage();
  for (const command of CLI_CONTRACT.commands)
    assert.match(usage, new RegExp(escape(command.usage)));
  for (const option of CLI_CONTRACT.options) assert.match(usage, new RegExp(escape(option.syntax)));
});

/**
 * Documentation is published one immutable line per MAJOR.MINOR, so a schema
 * URL that stayed pinned across a release would point at the previous line's
 * copy of itself.
 */
function publishedSchemaUrl(name: string): string {
  const [major, minor] = packageMetadata.version.split('.');
  return `https://hector-ae21.github.io/octoform-docs/${major}.${minor}/assets/${name}`;
}

test('every generated schema is published under this release documentation line', () => {
  for (const name of [
    'cli-output.schema.json',
    'config.schema.json',
    'plan-artifact.schema.json',
  ] as const) {
    assert.equal(readJson<JsonSchema>(`reference/${name}`).$id, publishedSchemaUrl(name));
  }
});

test('the configuration schema exposes the strict Config contract', () => {
  const schema = readJson<JsonSchema>('reference/config.schema.json');
  const config = schema.definitions.Config;
  assert.equal(schema.$id, publishedSchemaUrl('config.schema.json'));
  assert.equal(schema.$schema, 'http://json-schema.org/draft-07/schema#');
  assert.equal(schema.$ref, '#/definitions/Config');
  assert.equal(config?.additionalProperties, false);
  assert.equal(config?.required, undefined, 'either owner shape is accepted at the schema level');
  assert.ok(config?.properties?.version);
  assert.ok(config?.properties?.owner);
  assert.ok(config?.properties?.owners);
  assert.ok(config?.properties?.policies);
  assert.ok(config?.properties?.defaults);
  assert.ok(config?.properties?.types);
  assert.ok(config?.properties?.repos);
});

test('the published configuration model describes the shape the loader enforces', () => {
  const model = readJson<{
    schemaVersion: number;
    contractVersion: number;
    productVersion: string;
    precedence: string[];
    semantics: Array<{ shape: string; field: string; merge: string }>;
  }>('reference/config-model.json');

  assert.equal(model.schemaVersion, 1);
  assert.equal(model.contractVersion, CONFIG_VERSION);
  assert.equal(model.productVersion, packageMetadata.version);
  assert.deepEqual(model.precedence, [...PRECEDENCE]);
  assert.deepEqual(model.semantics, collectionSemantics());

  const known = new Set(['merge-by-key', 'replace', 'union', 'ordered-append', 'not-layered']);
  for (const entry of model.semantics) {
    assert.ok(known.has(entry.merge), `${entry.shape}.${entry.field} declares ${entry.merge}`);
  }
});

test('every implemented route has capabilities and permission evidence', () => {
  const capabilities = readJson<CapabilityRegister>('reference/capabilities.json');
  const permissions = readJson<PermissionRegister>('reference/permissions.json');
  const surface = readJson<{ rest: { implementedRoutes: Record<string, string[]> } }>(
    'reference/github-api-surface.config.json',
  );
  const implementedRoutes = Object.values(surface.rest.implementedRoutes).flat();
  const capabilityIds = new Set(capabilities.capabilities.map((capability) => capability.id));
  const profileIds = new Set(permissions.profiles.map((profile) => profile.id));

  assert.equal(capabilities.schemaVersion, 1);
  assert.equal(permissions.schemaVersion, 1);
  assert.equal(capabilities.productVersion, packageMetadata.version);
  assert.equal(permissions.productVersion, packageMetadata.version);
  assert.deepEqual(
    permissions.operations.map((operation) => operation.route),
    [...implementedRoutes].sort(),
  );
  for (const operation of permissions.operations) {
    assert.ok(operation.capabilityIds.length > 0, operation.route);
    assert.ok(operation.permissionProfiles.length > 0, operation.route);
    for (const capability of operation.capabilityIds) assert.ok(capabilityIds.has(capability));
    for (const profile of operation.permissionProfiles) assert.ok(profileIds.has(profile));
  }
});

test('SHA256SUMS authenticates every generated release reference', () => {
  const expected = new Map(
    readFileSync(resolve(root, 'reference/SHA256SUMS'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => {
        const [digest, name] = line.split(/\s{2}/);
        assert.ok(digest);
        assert.ok(name);
        return [name, digest];
      }),
  );
  assert.deepEqual([...expected.keys()], releaseReferenceNames);
  for (const [name, digest] of expected) {
    const actual = createHash('sha256')
      .update(readFileSync(resolve(root, 'reference', name)))
      .digest('hex');
    assert.equal(actual, digest, name);
  }
});

test('release references use canonical LF line endings', () => {
  for (const name of [...releaseReferenceNames, 'SHA256SUMS']) {
    assert.doesNotMatch(readFileSync(resolve(root, 'reference', name), 'utf8'), /\r/, name);
  }
});

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(root, path), 'utf8')) as T;
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
