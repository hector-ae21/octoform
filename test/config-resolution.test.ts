/** What the resolved configuration makes of what was written empty, and of topic spellings. */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { stringify } from 'yaml';
import { ConfigError, loadConfig, resolvePolicy } from '../src/config/resolve.js';
import { OWNER_BLOCK } from '../src/config/shape.js';
import { capability } from '../src/github/capabilities.js';
import { planRepo } from '../src/core/plan.js';
import type { ObjectShape, RepoDetail, ResolvedConfig, ValueShape } from '../src/types/index.js';
import { publicKeyLine } from './support/public-keys.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-resolution-'));
after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'seed.txt'), 'seed\n', 'utf8');

let counter = 0;

function write(content: unknown): string {
  const name = `file-${counter++}.yml`;
  const text = typeof content === 'string' ? content : stringify(content);
  writeFileSync(join(dir, name), text, 'utf8');
  return name;
}

const load = (content: unknown): ResolvedConfig => loadConfig(join(dir, write(content)));

type Mapping = Record<string, unknown>;

/** A valid entry for each list of mappings that does not accept an empty one. */
const SAMPLES: Readonly<Record<string, Mapping>> = {
  AutolinkPolicy: { prefix: 'T-', url: 'https://example.com/<num>', alphanumeric: true },
  BranchProtectionPolicy: { branch: 'main' },
  BypassReviewerPolicy: { team: 'core', mode: 'always' },
  DeployKeyPolicy: { title: 'ci', key: publicKeyLine('ssh-ed25519', 1), read_only: true },
  EnvironmentPolicy: { name: 'prod' },
  FilePolicy: { path: 'a.txt', from: 'seed.txt', mode: 'create-if-missing' },
  LabelPolicy: { name: 'bug' },
  MilestonePolicy: { title: 'v1' },
  OrganizationRulesetPolicy: { name: 'main' },
  RulesetPolicy: { name: 'main' },
  SecurityConfigurationPolicy: { name: 'base' },
  WebhookPolicy: { url: 'https://example.com/hook' },
};

/** One list of mappings, or one object inside its entries. */
interface Target {
  path: string;
  shape: ObjectShape;
  /** A configuration whose entry, or object inside it, is the one given. */
  wrap: (held: Mapping) => Mapping;
  sample: Mapping;
}

function targets(): Target[] {
  const found: Target[] = [];
  const visited = new Set<string>();
  const visit = (
    shape: ObjectShape,
    path: string,
    wrap: (held: Mapping) => unknown,
    inList: boolean,
  ): void => {
    for (const [key, field] of Object.entries(shape.fields)) {
      const at = path === '' ? key : `${path}.${key}`;
      const value: ValueShape = field.shape;
      if (value.kind === 'object-list') {
        const entry = value.of();
        if (visited.has(entry.name)) continue;
        visited.add(entry.name);
        const sample = SAMPLES[entry.name] ?? {};
        const listed = (held: Mapping): unknown => wrap({ [key]: [held] });
        found.push({ path: `${at}[]`, shape: entry, wrap: listed as Target['wrap'], sample });
        visit(entry, `${at}[]`, (held) => listed({ ...sample, ...held }), true);
      } else if (value.kind === 'object' || value.kind === 'value-or-object') {
        const inner = value.of();
        const nested = (held: Mapping): unknown => wrap({ [key]: held });
        if (inList) {
          found.push({ path: at, shape: inner, wrap: nested as Target['wrap'], sample: {} });
        }
        visit(inner, at, nested, inList);
      }
    }
  };
  visit(OWNER_BLOCK, '', (held) => ({ owner: 'account', ...held }), false);
  return found;
}

function outcome(content: unknown): { resolved: ResolvedConfig } | { refused: string } {
  try {
    return { resolved: load(content) };
  } catch (error) {
    assert.ok(error instanceof ConfigError, (error as Error).stack);
    return { refused: error.message.replace(/file-\d+\.yml/gu, 'file.yml') };
  }
}

test('the lists of mappings are found', () => {
  const paths = targets().map((target) => target.path);
  for (const expected of [
    'defaults.rulesets[]',
    'organization.rulesets[].bypass[]',
    'defaults.labels[]',
    'organization.webhooks[]',
    'organization.rulesets[].repositories.properties[]',
    'classify.rules[]',
  ]) {
    assert.ok(paths.includes(expected), expected);
  }
});

for (const { path, shape, wrap, sample } of targets()) {
  test(`a null field of ${path} is the same as one left out`, () => {
    for (const field of Object.keys(shape.fields)) {
      const { [field]: _left, ...without } = sample;
      assert.deepEqual(
        outcome(wrap({ ...without, [field]: null })),
        outcome(wrap(without)),
        `${path}.${field}`,
      );
    }
  });
}

test('null fields of list entries are dropped wherever the list is declared', () => {
  const labels = [{ name: 'bug', color: null }];
  const imported = write({ types: { lib: { labels } } });
  const resolved = load({
    version: 1,
    imports: [imported],
    policies: { shared: { milestones: [{ title: 'v1', due: null }] } },
    owners: {
      account: {
        defaults: { policies: ['shared'] },
        repos: { thing: { rulesets: [{ name: 'main', bypass: null }] } },
      },
    },
  });
  const [scope] = resolved.owners;
  assert.deepEqual(scope?.types?.lib?.labels, [{ name: 'bug' }]);
  assert.deepEqual(scope?.defaults?.milestones, [{ title: 'v1' }]);
  assert.deepEqual(scope?.repos?.thing?.rulesets, [{ name: 'main' }]);
});

test('a null in the JSON a classification rule matches is kept', () => {
  const when = { file_exists: 'package.json', json: { private: null } };
  const resolved = load({ owner: 'account', classify: { rules: [{ when, type: 'lib' }] } });
  assert.deepEqual(resolved.owners[0]?.classify?.rules?.[0]?.when, when);
});

test('a list entry written wholly empty is refused', () => {
  assert.throws(
    () => load('owner: account\ndefaults:\n  labels:\n    -\n'),
    /"defaults\.labels\[0\]" must be a mapping/u,
  );
});

const observed: RepoDetail = {
  name: 'thing',
  visibility: 'public',
  archived: false,
  default_branch: 'main',
  description: null,
  homepage: null,
  topics: ['cli', 'tool'],
  settings: { 'repo.topics': ['cli', 'tool'] },
};

const topicsPlan = (topics: string[]) =>
  planRepo(
    'account',
    observed,
    { repo: { topics } },
    { rulesetCapability: capability('supported', 'assumed', 'permission'), ownerKind: 'org' },
  );

test('topics that differ from the stored ones only in case or repetition plan nothing', () => {
  assert.deepEqual(topicsPlan(['CLI', 'tool', 'Tool']), []);
});

test('changed topics are written in lowercase, once each', () => {
  const [change] = topicsPlan(['CLI', 'New', 'new']);
  assert.deepEqual(change?.to, ['cli', 'new']);
});

for (const [title, types] of [
  ['the only type', '  library:\n'],
  ['one of several types', '  library:\n  other: { manage: false }\n'],
] as const) {
  test(`a type declared empty as ${title} can be used by a repository`, () => {
    const [scope] = load(
      `owner: account\ntypes:\n${types}repos:\n  thing: { type: library }\n`,
    ).owners;
    assert.ok(scope);
    assert.deepEqual(scope.types?.library, {});
    assert.deepEqual(resolvePolicy(scope, observed), {});
  });
}

test('a type that is not declared is still refused beside an empty one', () => {
  assert.throws(
    () => load('owner: account\ntypes:\n  library:\nrepos:\n  thing: { type: other }\n'),
    /declares the type "other"/u,
  );
});
