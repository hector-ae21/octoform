import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { stringify } from 'yaml';
import { loadConfig, resolvePolicy } from '../src/config/resolve.js';
import { CONFIG, OWNER_BLOCK, POLICY_SET, collectionSemantics } from '../src/config/shape.js';
import type {
  Field,
  ObjectShape,
  OwnerScope,
  PolicySet,
  RepoState,
  SemanticsEntry,
  ValueShape,
} from '../src/types/index.js';
import { publicKeyLine } from './support/public-keys.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-layering-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const seed = join(dir, 'seed.txt');
writeFileSync(seed, 'seed\n', 'utf8');

let counter = 0;

function write(content: unknown): string {
  const name = `file-${counter++}.yml`;
  writeFileSync(
    join(dir, name),
    typeof content === 'string' ? content : stringify(content),
    'utf8',
  );
  return name;
}

function scopeOf(content: unknown, owner = 'account'): OwnerScope {
  const found = loadConfig(join(dir, write(content))).owners.find((scope) => scope.owner === owner);
  assert.ok(found, `no scope for ${owner}`);
  return found;
}

/** Load `over` as the file that imports `base`. */
function layered(base: object, over: object): OwnerScope {
  return scopeOf({ owner: 'account', ...over, imports: [write(base)] });
}

const repo: RepoState = {
  name: 'thing',
  visibility: 'public',
  archived: false,
  default_branch: 'main',
  description: null,
  homepage: null,
  topics: [],
};

type Mapping = Record<string, unknown>;

/**
 * A value the loader accepts for `shape`, filled all the way down. `tag` makes
 * the values of two layers distinguishable. `policies` references are left out
 * unless asked for, because they need a declaration to point at.
 */
function sample(shape: ValueShape, tag: string, key = '', references = false): unknown {
  switch (shape.kind) {
    case 'scalar':
      if (key === 'from') return seed;
      if (shape.form === 'owner/name') return `acme/${tag}`;
      if (key === 'domain') return `${tag}.example.com`;
      if (shape.values?.includes('selected')) return 'selected';
      if (key === 'use_default') return false;
      if (shape.type === 'boolean') return tag !== 'over';
      if (shape.type === 'integer') return tag === 'over' ? 2 : 1;
      if (shape.values) return shape.values[tag === 'over' ? 1 : 0] ?? shape.values[0];
      return tag;
    case 'any':
      /** A value that refuses a text, as a secret does, takes a removal. */
      return shape.problem?.(tag) ? { mode: 'absent' } : tag;
    case 'value-or-object':
      return sampleObject(shape.of(), tag, references);
    case 'scalar-list':
      /** Code scanning analyzes only the languages it knows. */
      if (key === 'languages') return [tag === 'over' ? 'python' : 'go'];
      if (shape.type === 'integer') return [tag === 'over' ? 2 : 1];
      if (shape.values) return [shape.values[tag === 'over' ? 1 : 0]];
      return [tag];
    case 'object':
      return sampleObject(shape.of(), tag, references);
    case 'object-list':
      return [sampleObject(shape.of(), tag, references)];
    case 'map': {
      const entry = sample(shape.of(), tag, '', references);
      /** A map that refuses a text, as secrets do, takes a removal. */
      return { [tag]: shape.entryProblem?.(tag, entry) ? { mode: 'absent' } : entry };
    }
  }
}

function sampleObject(shape: ObjectShape, tag: string, references: boolean): Mapping {
  const sampled: Mapping = Object.fromEntries(
    Object.entries(shape.fields)
      .filter(([key]) => references || key !== 'policies')
      .map(([key, field]) => [key, sample(field.shape, tag, key, references)]),
  );
  if (shape.name === 'CodeScanningRunnerPolicy') return { type: 'labeled', label: tag };
  if (shape.name === 'DependabotRunnerPolicy') return { type: 'labeled', label: tag, group: tag };
  /** Only a labeled runner takes labels and a group. */
  if (shape.name === 'CopilotRunnerPolicy') return { ...sampled, type: 'labeled' };
  if (shape.name === 'BypassReviewerPolicy') return { team: tag, mode: 'always' };
  if (shape.name === 'SecurityPolicy') {
    /** One product excludes the other, and reviewers need their bypass on. */
    const { advanced_security: _, ...rest } = sampled;
    return { ...rest, secret_scanning_delegated_bypass: true };
  }
  if (shape.name === 'SecurityConfigurationPolicy') return { ...sampled, mode: 'present' };
  if (shape.name === 'PagesPolicy') {
    /** A source loads only beside the build that publishes it. */
    return { ...sampled, build: 'branch', mode: 'present' };
  }
  if (shape.name === 'AutolinkPolicy') {
    return { ...sampled, url: `https://${tag}.example.com/<num>`, mode: 'present' };
  }
  if (shape.name === 'DeployKeyPolicy') {
    return { ...sampled, key: publicKeyLine('ssh-ed25519', tag.charCodeAt(0)), mode: 'present' };
  }
  /** A webhook is named by URLs, which a bare tag is not. */
  return shape.name === 'WebhookPolicy'
    ? {
        ...sampled,
        url: `https://${tag}.example.com/`,
        rename_from: [`https://${tag}.example.org/`],
        mode: 'present',
      }
    : sampled;
}

/** Drop every `policies` list, which loading consumes. */
function withoutReferences(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutReferences);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'policies')
      .map(([key, child]) => [key, withoutReferences(child)]),
  );
}

const PLACEMENTS: ReadonlyArray<{
  name: string;
  omit: string[];
  load: (block: Mapping, policies: Mapping) => OwnerScope;
}> = [
  {
    name: 'at the root of a single-owner file',
    omit: [],
    load: (block, policies) => scopeOf({ owner: 'account', policies, ...block }),
  },
  {
    name: 'in an import',
    omit: [],
    load: (block, policies) => layered({ policies, ...block }, {}),
  },
  {
    name: 'under owners.<login>',
    omit: [],
    load: (block, policies) => scopeOf({ version: 1, policies, owners: { account: block } }),
  },
  {
    name: 'at the shared root of a multi-owner file',
    omit: ['repos'],
    load: (block, policies) => scopeOf({ version: 1, policies, ...block, owners: { account: {} } }),
  },
];

for (const placement of PLACEMENTS) {
  test(`every declared owner field reaches the scope ${placement.name}`, () => {
    const block = sampleObject(OWNER_BLOCK, 'sample', true);
    for (const key of placement.omit) delete block[key];

    const { owner, ...resolved } = placement.load(block, { sample: {} });

    assert.equal(owner, 'account');
    assert.deepEqual(resolved, withoutReferences(block));
  });

  test(`a policy reference is followed from every layer ${placement.name}`, () => {
    const layer = { policies: ['marker'] };
    const block: Mapping = {
      defaults: layer,
      types: { sample: { ...layer } },
      repos: { thing: { ...layer } },
    };
    for (const key of placement.omit) delete block[key];

    const scope = placement.load(block, { marker: { manage: false } });

    assert.deepEqual(scope.defaults, { manage: false });
    assert.deepEqual(scope.types?.sample, { manage: false });
    if (!placement.omit.includes('repos')) assert.deepEqual(scope.repos?.thing, { manage: false });
  });
}

/** The keys leading to the named shape, never passing through a list. */
function route(from: ObjectShape, name: string): string[] | undefined {
  if (from.name === name) return [];
  for (const [key, field] of Object.entries(from.fields)) {
    let shape = field.shape;
    const steps = [key];
    if (shape.kind === 'map') {
      shape = shape.of();
      steps.push('entry');
    }
    if (shape.kind !== 'object') continue;
    const rest = route(shape.of(), name);
    if (rest) return [...steps, ...rest];
  }
  return undefined;
}

function declaringShape(name: string): ObjectShape | undefined {
  if (name === CONFIG.name) return CONFIG;
  const path = route(CONFIG, name);
  if (!path) return undefined;
  let shape: ObjectShape = CONFIG;
  for (let index = 0; index < path.length; index++) {
    let value: ValueShape = (shape.fields[path[index] as string] as Field).shape;
    if (value.kind === 'map') {
      value = value.of();
      index++;
    }
    assert.equal(value.kind, 'object');
    if (value.kind === 'object') shape = value.of();
  }
  return shape;
}

/** Two layer values for one field, and what its published rule makes of them. */
function layers(entry: SemanticsEntry, field: Field): [unknown, unknown, unknown] {
  const shape = field.shape;
  switch (entry.merge) {
    case 'replace': {
      const base = sample(shape, 'base', entry.field);
      const over =
        shape.kind === 'object' &&
        !['PagesPolicy', 'CodeScanningPolicy'].includes(entry.shape) &&
        entry.field !== 'dependabot_runner'
          ? {}
          : sample(shape, 'over', entry.field);
      return [base, over, over];
    }
    case 'union':
      return [
        ['shared', 'base'],
        ['shared', 'over'],
        ['shared', 'base', 'over'],
      ];
    case 'ordered-append': {
      const base = sample(shape, 'base') as unknown[];
      const over = sample(shape, 'over') as unknown[];
      return [base, over, [...over, ...base]];
    }
    case 'merge-by-key': {
      if (shape.kind === 'map') {
        const base = sample(shape, 'base') as Mapping;
        const over = sample(shape, 'over') as Mapping;
        return [base, over, { ...base, ...over }];
      }
      assert.equal(shape.kind, 'object', `${entry.shape}.${entry.field}`);
      const children = Object.entries(shape.kind === 'object' ? shape.of().fields : {}).filter(
        /**
         * `build` and `source` hold together, so neither is combined alone, and a
         * runner's `type` decides whether it takes labels and a group.
         */
        ([key]) =>
          key !== 'policies' &&
          !(entry.field === 'pages' && ['build', 'source'].includes(key)) &&
          !(entry.field === 'runner' && key === 'type'),
      );
      const [first, second] = children.map(([key, child], index) => ({
        [key]: sample(child.shape, index === 0 ? 'base' : 'over', key),
      }));
      return [first, second ?? {}, { ...first, ...second }];
    }
    default:
      assert.fail(`no layering case for "${entry.merge}" on ${entry.shape}.${entry.field}`);
  }
}

function at(value: unknown, path: string[]): unknown {
  return path.reduce<unknown>((node, key) => (node as Mapping | undefined)?.[key], value);
}

/** A selection of actions, or of repositories, loads only beside the setting that selects it. */
function nest(path: string[], value: unknown): Mapping {
  return path.reduceRight<unknown>(
    (child, key, index) => ({
      [key]: child,
      ...(key === 'source' && path[index - 1] === 'pages' ? { build: 'branch' } : {}),
      ...(key === 'selected_actions' ? { allowed_actions: 'selected' } : {}),
      ...(key === 'repositories' &&
      ['actions', 'self_hosted_runners'].includes(path[index - 1] ?? '')
        ? { enabled_repositories: 'selected' }
        : {}),
      ...(key === 'repositories' && path[index - 1] === 'immutable_releases'
        ? { enforced_repositories: 'selected' }
        : {}),
    }),
    value,
  ) as Mapping;
}

/** Entries of shapes held only inside lists never meet a second layer. */
const published = collectionSemantics();
const layerable = published.filter((entry) => declaringShape(entry.shape));

test('the published rules that layering can reach are all exercised', () => {
  const unreachable = published.filter((entry) => !layerable.includes(entry));
  for (const entry of unreachable) assert.equal(route(CONFIG, entry.shape), undefined);
  assert.ok(layerable.some((entry) => entry.shape === 'AccessPolicy'));
  assert.ok(layerable.some((entry) => entry.shape === 'OrganizationPolicy'));
});

for (const entry of layerable) {
  const label = `${entry.shape}.${entry.field} (${entry.merge})`;
  const field = declaringShape(entry.shape)?.fields[entry.field] as Field;

  if (entry.merge === 'not-layered') {
    test(`${label} is not inherited through an import`, () => {
      const nested = write({ defaults: { manage: false } });
      const scope = layered({ imports: [nested] }, {});
      assert.equal(entry.field in scope, false);
      assert.deepEqual(scope.defaults, { manage: false });
    });
    continue;
  }

  if (entry.shape === CONFIG.name && entry.field === 'owners') {
    test(`${label} across an import`, () => {
      const path = write({
        version: 1,
        imports: [write({ owners: { first: {} } })],
        owners: { second: {} },
      });
      assert.deepEqual(
        loadConfig(join(dir, path)).owners.map((scope) => scope.owner),
        ['first', 'second'],
      );
    });
    continue;
  }

  if (entry.shape === CONFIG.name && entry.field === 'policies') {
    test(`${label} across an import`, () => {
      const scope = layered(
        { policies: { shared: { features: { issues: true } }, base: { manage: false } } },
        {
          policies: { shared: { features: { wiki: true } } },
          defaults: { policies: ['base', 'shared'] },
        },
      );
      assert.deepEqual(scope.defaults, { manage: false, features: { issues: true, wiki: true } });
    });
    continue;
  }

  if (entry.field === 'policies') {
    test(`${label} across an import`, () => {
      const path = route(OWNER_BLOCK, entry.shape);
      assert.ok(path, label);
      const scope = layered(
        {
          policies: { first: { manage: false }, second: { features: { wiki: true } } },
          ...nest([...path, entry.field], ['first']),
        },
        nest([...path, entry.field], ['second']),
      );
      assert.deepEqual(at(scope, path), { features: { wiki: true } });
    });
    continue;
  }

  const underOwner = entry.shape === OWNER_BLOCK.name;
  const path = underOwner || entry.shape === CONFIG.name ? [] : route(OWNER_BLOCK, entry.shape);
  assert.ok(path, label);

  test(`${label} across an import`, () => {
    const [base, over, expected] = layers(entry, field);
    const place = (value: unknown): Mapping => {
      const block = nest([...path, entry.field], value);
      return underOwner ? { version: 1, owners: { account: block } } : block;
    };
    const scope = underOwner
      ? scopeOf({ ...place(over), imports: [write(place(base))] })
      : layered(place(base), place(over));
    assert.deepEqual(at(scope, [...path, entry.field]), expected);
  });

  const inPolicy = route(POLICY_SET, entry.shape);
  if (!inPolicy) continue;

  test(`${label} across policy layers`, () => {
    const pairs = [
      ['defaults', 'type'],
      ['type', 'repo'],
      ['defaults', 'repo'],
    ] as const;
    for (const [wider, narrower] of pairs) {
      const [base, over, expected] = layers(entry, field);
      const declared: Record<string, Mapping> = { defaults: {}, type: {}, repo: {} };
      declared[wider] = nest([...inPolicy, entry.field], base);
      declared[narrower] = nest([...inPolicy, entry.field], over);
      const scope = scopeOf({
        owner: 'account',
        defaults: declared.defaults,
        types: { lib: declared.type },
        repos: { thing: { ...declared.repo, type: 'lib' } },
      });
      assert.deepEqual(
        at(resolvePolicy(scope, repo), [...inPolicy, entry.field]),
        expected,
        `${wider} under ${narrower}`,
      );
    }
  });
}

/** The policy of `thing` when `entry` is layered over `defaults`. */
function policyFor(defaults: PolicySet, entry: unknown): PolicySet {
  return resolvePolicy(scopeOf({ owner: 'account', defaults, repos: { thing: entry } }), repo);
}

const granted: PolicySet = {
  access: { users: { octocat: 'read' }, teams: { core: 'admin', docs: 'write' } },
  properties: { tier: 'gold', area: 'web' },
};

test('a repository entry adding one team keeps the grants from the defaults', () => {
  const policy = policyFor(granted, { access: { teams: { ops: 'read' } } });
  assert.deepEqual(policy.access, {
    users: { octocat: 'read' },
    teams: { core: 'admin', docs: 'write', ops: 'read' },
  });
});

test('a null grant cancels only that grant', () => {
  const policy = policyFor(granted, { access: { teams: { core: null } } });
  assert.deepEqual(policy.access?.teams, { core: null, docs: 'write' });
  assert.deepEqual(policy.access?.users, { octocat: 'read' });
});

test('an empty access block says nothing', () => {
  assert.deepEqual(policyFor(granted, { access: null }).access, granted.access);
  assert.deepEqual(policyFor(granted, { access: { teams: null } }).access, granted.access);
});

test('properties combine by name and cancel by name', () => {
  assert.deepEqual(policyFor(granted, { properties: { tier: 'silver' } }).properties, {
    tier: 'silver',
    area: 'web',
  });
  assert.deepEqual(policyFor(granted, { properties: { tier: null } }).properties, {
    tier: null,
    area: 'web',
  });
  assert.deepEqual(policyFor(granted, { properties: null }).properties, granted.properties);
});

/** Every field that combines by key, all left empty. */
const EMPTY = `
organization:
classify:
audit:
defaults:
types:
repos:
exclude:
policies:
`;

const FILLED = `
organization: { profile: { company: Example } }
classify: { property: kind }
audit: { max_topics: 3 }
defaults:
  features: { issues: true }
  access: { teams: { core: admin } }
types: { lib: { manage: false } }
repos: { thing: { manage: false } }
exclude: { repos: [old] }
`;

test('empty blocks in the importing file do not drop what it imports', () => {
  const preset = write(FILLED);
  const expected = scopeOf({ owner: 'account', imports: [preset] });
  assert.deepEqual(scopeOf(`owner: account\nimports: [${preset}]\n${EMPTY}`), expected);
  assert.deepEqual(
    scopeOf(
      `owner: account\nimports: [${preset}]\n` +
        'organization: { profile: , teams: }\n' +
        'defaults: { features: , merge: , security: , repo: , default_branch: , access: , properties: }\n',
    ),
    expected,
  );
});

test('empty blocks with nothing beneath them are left out', () => {
  assert.deepEqual(scopeOf(`owner: account\n${EMPTY}`), { owner: 'account' });
  assert.deepEqual(
    scopeOf('version: 1\nowners:\n  account:\n    organization:\n    defaults: { access: }\n'),
    { owner: 'account', defaults: {} },
  );
  assert.deepEqual(scopeOf('owner: account\ndefaults: { features: , properties: }\n').defaults, {});
});

test('an owner declared with nothing under it is an owner with an empty block', () => {
  assert.deepEqual(scopeOf('version: 1\nowners:\n  account:\n'), { owner: 'account' });

  const preset = write('version: 1\nowners:\n  account:\n    defaults: { manage: false }\n');
  assert.deepEqual(scopeOf(`imports: [${preset}]\nowners:\n  account:\n`), {
    owner: 'account',
    defaults: { manage: false },
  });
});

test('a key the shape does not declare is carried by the more specific layer', () => {
  const scope = {
    owner: 'account',
    defaults: { custom: { a: 1 } },
    types: { lib: { custom: { b: 2 } } },
  } as unknown as OwnerScope;
  assert.deepEqual(resolvePolicy(scope, { ...repo, type: 'lib' }), { custom: { b: 2 } });
});

for (const key of ['constructor', '__proto__']) {
  test(`"${key}" as a key of a closed object is reported as unknown`, () => {
    assert.throws(
      () => scopeOf(`owner: account\ndefaults:\n  ${key}: true\n`),
      new RegExp(`unknown key "${key}"`),
    );
  });
}

test('organization from an import and from the owner block combine by key', () => {
  const preset = write({
    organization: {
      profile: { company: 'Example' },
      rulesets: [{ name: 'inherited' }],
      teams: { core: { description: 'Core', membership: { members: ['a', 'b'] } } },
    },
  });
  const scope = scopeOf({
    version: 1,
    imports: [preset],
    owners: {
      account: {
        organization: {
          profile: { location: 'Madrid' },
          rulesets: [{ name: 'own' }],
          teams: { core: { membership: { members: ['c'] } } },
        },
      },
    },
  });

  assert.deepEqual(scope.organization, {
    profile: { company: 'Example', location: 'Madrid' },
    rulesets: [{ name: 'own' }],
    teams: { core: { description: 'Core', membership: { members: ['c'] } } },
  });
});

test('a __proto__ key in a map stays an ordinary key', () => {
  const layer = (value: string): string =>
    write(`
types:
  __proto__: { manage: false }
defaults:
  properties: { __proto__: ${value} }
organization:
  teams:
    __proto__: { description: ${value} }
`);
  const base = layer('base');
  const scope = scopeOf(`owner: account\nimports: [${base}, ${layer('over')}]\n`);

  for (const map of [scope.types, scope.defaults?.properties, scope.organization?.teams]) {
    assert.ok(map);
    assert.equal(Object.getPrototypeOf(map), Object.prototype);
    assert.ok(Object.hasOwn(map, '__proto__'));
  }
  assert.equal(
    Object.getOwnPropertyDescriptor(scope.defaults?.properties, '__proto__')?.value,
    'over',
  );
  assert.equal(({} as Mapping).description, undefined);
});
