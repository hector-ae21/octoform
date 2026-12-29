/** Repositories `properties sync` and `classify --apply` never write to. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Ajv } from 'ajv';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/cli-output.schema.json', 'utf8')) as object,
);

const repository = (settings: Record<string, unknown> = {}): FakeRepository => ({
  settings,
  properties: {},
  rulesets: [],
});

function world(config: string, extra: Partial<FakeOwner> = {}): Fixture {
  const acme: FakeOwner = {
    id: 11,
    kind: 'org',
    settings: {},
    repos: {
      open: repository(),
      out: repository(),
      old: repository({ archived: true }),
      hands: repository(),
    },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...extra,
  };
  return fixture(config, { acme });
}

const head = `version: 1
owner: acme
classify:
  property: kind
  rules: [{ type: lib, when: { visibility: public } }]
types: { lib: {} }
exclude: { repos: [Out] }
`;

const declared = `${head}repos:
  Open: { type: lib }
  out: { type: lib }
  old: { type: lib }
  gone: { type: lib }
  hands: { type: lib, manage: false }
`;

/** The repositories each values request named. */
const sent = (run: CliRun): string[][] =>
  run.writes
    .filter((request) => request.path.endsWith('/properties/values'))
    .map((request) => (request.body as { repository_names: string[] }).repository_names);

interface Document {
  owners: Array<{ warnings?: Array<{ code: string; message: string }> }>;
}

function warnings(run: CliRun): Array<{ code: string; message: string }> {
  const found = JSON.parse(run.stdout) as Document;
  assert.ok(validate(found), JSON.stringify(validate.errors, null, 2) + run.stdout);
  return found.owners[0]?.warnings ?? [];
}

const sync = ['properties', 'sync', '--yes', '--format', 'json'];
const record = ['classify', '--apply', '--yes', '--format', 'json'];

describe('repositories left alone', { concurrency: true }, () => {
  test('properties sync writes only to the others, and says why once', async () => {
    const run = await world(declared).run(sync);

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(sent(run), [['open']]);
    const [warning, ...more] = warnings(run);
    assert.deepEqual(more, []);
    assert.equal(warning?.code, 'run.repository-excluded');
    for (const named of [
      'out (excluded by the configuration)',
      'old (archived)',
      'gone (no such repository)',
      'hands (manage: false)',
    ]) {
      assert.ok(warning?.message.includes(named), warning?.message);
      assert.ok(run.stderr.includes(named), run.stderr);
    }
  });

  test('properties sync with nothing left sends no value', async () => {
    const run = await world(`${head}repos:\n  old: { type: lib }\n`).run(sync);

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(sent(run), []);
    assert.equal(warnings(run)[0]?.code, 'run.repository-archived');
    assert.doesNotMatch(run.stderr, /already recorded/u);
  });

  test('properties sync finds the property and its values under another spelling', async () => {
    const config = `${head.replace('property: kind', 'property: Kind')}repos:\n  open: { type: lib }\n`;
    const target = world(config, {
      properties: { kind: { value_type: 'single_select', allowed_values: ['lib'] } },
      repos: { open: { ...repository(), properties: { kind: 'lib' } } },
    });

    const run = await target.run(['properties', 'sync', '--yes']);

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.writes, []);
  });

  test('classify --apply skips a repository with manage: false', async () => {
    const run = await world(`${head}repos:\n  Hands: { manage: false }\n`).run(record);

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(sent(run), [['open']]);
    const [warning, ...more] = warnings(run);
    assert.deepEqual(more, []);
    assert.ok(warning?.message.includes('hands (manage: false)'), warning?.message);
  });

  test('classify --apply asks nothing when every proposal is left alone', async () => {
    const run = await world(`${head}defaults: { manage: false }\n`).run(['classify', '--apply']);

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.writes, []);
    assert.doesNotMatch(run.stdout, /Record \d/u);
  });
});
