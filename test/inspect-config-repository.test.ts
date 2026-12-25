import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { inspectRepositoryPolicy } from '../src/commands/inspect.js';
import { leavesOf } from '../src/core/leaves.js';
import { mergeByShape } from '../src/config/merge.js';
import { loadConfig, loadConfigTraced, resolvePolicy } from '../src/config/resolve.js';
import { OWNER_BLOCK, collectionSemantics } from '../src/config/shape.js';
import type {
  InspectedRepositoryPolicy,
  MergeTrace,
  OwnerBlock,
  RepoState,
} from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-inspect-repository-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, content: string): string {
  const path = join(dir, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
  return path;
}

write(
  'shared/deepest.yml',
  `
defaults:
  repo: { homepage: "https://example.com", topics: [deep] }
  features: {}
`,
);
write(
  'shared/base.yml',
  `
imports: [deepest.yml]
policies:
  alerts:
    security: { vulnerability_alerts: true }
  safe:
    policies: [alerts]
    security: { secret_scanning: true }
defaults:
  policies: [safe]
  merge: &squash { allow_squash: true }
types:
  library:
    merge: { allow_rebase: false }
    rulesets: [{ name: main, block_deletion: true }]
exclude: { repos: [legacy] }
`,
);
const layered = write(
  'layered.yml',
  `
version: 1
imports: [shared/base.yml]
defaults:
  repo: { topics: [a, b] }
owners:
  acme:
    defaults:
      merge: { allow_squash: false }
    types:
      site: {}
    repos:
      Svc: { type: library, security: { secret_scanning: false }, repo: { homepage: ~ } }
      old: { manage: false }
  globex:
`,
);
const aliased = write(
  'aliased.yml',
  `
owner: acme
defaults:
  merge: &merge { allow_squash: true }
types:
  library:
    merge: *merge
`,
);

function inspect(
  path: string,
  owner: string,
  name: string,
  type?: string,
): InspectedRepositoryPolicy {
  const { config, trace } = loadConfigTraced(path);
  const scope = config.owners.find((held) => held.owner === owner);
  assert.ok(scope);
  return inspectRepositoryPolicy(scope, { name, type }, trace, path);
}

const from = (layer: string, file: string) => [{ layer, file }];

describe('who wrote each value', () => {
  const report = inspect(layered, 'acme', 'svc');

  test('follows imports of imports, named policies, owner blocks, types and repositories', () => {
    assert.equal(report.name, 'Svc');
    assert.equal(report.type, 'library');
    assert.equal(report.managed, true);
    assert.deepEqual(report.origins, {
      'security.vulnerability_alerts': from('policies.alerts', 'shared/base.yml'),
      'security.secret_scanning': from('owners.acme.repos.Svc', 'layered.yml'),
      'repo.homepage': [{ layer: 'owners.acme.repos.Svc', file: 'layered.yml', cancelled: true }],
      'repo.topics': from('defaults', 'layered.yml'),
      features: from('defaults', 'shared/deepest.yml'),
      'merge.allow_squash': from('owners.acme.defaults', 'layered.yml'),
      'merge.allow_rebase': from('types.library', 'shared/base.yml'),
      rulesets: from('types.library', 'shared/base.yml'),
    });
  });

  test('follows one YAML alias used in two layers as two', () => {
    assert.deepEqual(inspect(aliased, 'acme', 'x').origins, {
      'merge.allow_squash': from('defaults', 'aliased.yml'),
    });
    assert.deepEqual(inspect(aliased, 'acme', 'x', 'library').origins, {
      'merge.allow_squash': from('types.library', 'aliased.yml'),
    });
  });

  test('gives a shared root layer no owner prefix', () => {
    assert.deepEqual(
      inspect(layered, 'globex', 'x').origins['merge.allow_squash'],
      from('defaults', 'shared/base.yml'),
    );
  });

  test('says the type is unknown rather than guessing it', () => {
    const unknown = inspect(layered, 'acme', 'other');
    assert.equal(unknown.typeUnknown, true);
    assert.equal(unknown.type, undefined);
    assert.equal(unknown.policy.rulesets, undefined);
  });

  test('takes a given type, and prefers the one the configuration declares', () => {
    assert.ok(inspect(layered, 'acme', 'other', 'library').policy.rulesets);
    assert.equal(inspect(layered, 'acme', 'svc', 'site').type, 'library');
  });

  test('says an excluded repository and one under manage: false are not managed', () => {
    assert.equal(inspect(layered, 'acme', 'Legacy').managed, false);
    assert.equal(inspect(layered, 'acme', 'old').managed, false);
  });

  test('keeps every writer of a list that accumulates', () => {
    const trace: MergeTrace = new WeakMap();
    const written = (layer: string, block: OwnerBlock): OwnerBlock => {
      for (const mapping of [block.exclude, block.classify]) {
        if (!mapping) continue;
        const entries = Object.entries(mapping).map(
          ([key, value]) => [key, [{ layer, file: layer, value }]] as const,
        );
        trace.set(mapping, new Map(entries));
      }
      return block;
    };
    const rule = (type: string) => ({ when: {}, type });
    const merged = mergeByShape<OwnerBlock>(
      OWNER_BLOCK,
      written('wide', { exclude: { repos: ['a'] }, classify: { rules: [rule('x')] } }),
      written('narrow', { exclude: { repos: ['b'] }, classify: { rules: [rule('y')] } }),
      trace,
    );

    const writers = leavesOf(merged).map(({ path, mapping, key }) => [
      path,
      trace
        .get(mapping)
        ?.get(key)
        ?.map(({ layer }) => layer),
    ]);
    assert.deepEqual(Object.fromEntries(writers), {
      'exclude.repos': ['wide', 'narrow'],
      'classify.rules': ['narrow', 'wide'],
    });
  });

  test('has no accumulating list inside a policy, so each list has one writer', () => {
    const accumulating = collectionSemantics()
      .filter(({ merge }) => merge === 'union' || merge === 'ordered-append')
      .map(({ shape, field }) => `${shape}.${field}`);
    assert.deepEqual(accumulating.sort(), ['ClassifyConfig.rules', 'ExcludeConfig.repos']);
  });
});

/** The value at a dotted path, where a key may hold dots itself. */
function at(mapping: unknown, path: string): unknown {
  if (typeof mapping !== 'object' || mapping === null) return undefined;
  for (const [key, value] of Object.entries(mapping)) {
    if (key === path) return value;
    if (path.startsWith(`${key}.`)) {
      const found = at(value, path.slice(key.length + 1));
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** A list of files without `from`, which loading rewrites to an absolute path. */
function comparable(path: string, value: unknown): unknown {
  if (path !== 'files' || !Array.isArray(value)) return value;
  return value.map((file: object) => ({ ...file, from: undefined }));
}

test('every leaf of every repository of every example has a writer that holds it', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const upgrades = join(root, 'test/fixtures/upgrades');
  const configurations = [
    ...readdirSync(upgrades).map((release) => join(upgrades, release, 'octoform.yml')),
    join(root, '.github/octoform-audit.yml'),
    layered,
    aliased,
  ];
  let checked = 0;

  for (const path of configurations) {
    const plain = loadConfig(path);
    const { config, trace } = loadConfigTraced(path);
    assert.deepEqual(config, plain, path);

    for (const [index, scope] of config.owners.entries()) {
      const names = [...Object.keys(scope.repos ?? {}), ...(scope.exclude?.repos ?? []), 'other'];
      for (const name of names) {
        for (const type of [undefined, ...Object.keys(scope.types ?? {})]) {
          const report = inspectRepositoryPolicy(scope, { name, type }, trace, path);
          const unfollowed = plain.owners[index];
          assert.ok(unfollowed);
          const repo = { name, type: report.type } as RepoState;
          assert.deepEqual(report.policy, resolvePolicy(unfollowed, repo));

          for (const leaf of leavesOf(report.policy)) {
            const winner = report.origins[leaf.path]?.at(-1);
            assert.ok(winner, `${path}: ${name}: ${leaf.path}`);
            const file = parse(readFileSync(resolve(dirname(path), winner.file), 'utf8'), {
              merge: true,
            }) as unknown;
            assert.deepEqual(
              comparable(leaf.path, at(at(file, winner.layer), leaf.path)),
              comparable(leaf.path, leaf.value),
              `${path}: ${name}: ${leaf.path} from ${winner.layer} in ${winner.file}`,
            );
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked > 50, `only ${checked} values were checked`);
});

describe('inspect config --repo on the command line', () => {
  const configuration = `
version: 1
defaults: { features: { wiki: false } }
types:
  library: { features: { issues: true } }
owners:
  acme:
  globex:
`;

  test('prints one line per value, and asks GitHub nothing', async () => {
    const target = fixture(configuration, {});
    const run = await target.run(['inspect', 'config', '--repo', 'acme/svc', '--type', 'library']);

    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^ {2}features\.wiki: false +from defaults in octoform\.yml$/mu);
    assert.match(
      run.stdout,
      /^ {2}features\.issues: true +from types\.library in octoform\.yml$/mu,
    );
    assert.deepEqual(run.requests, []);
  });

  test('says that a declared type wins over --type', async () => {
    const target = fixture(
      'owner: acme\ntypes: { library: {}, site: {} }\nrepos: { Svc: { type: library } }\n',
      {},
    );
    const args = ['inspect', 'config', '--repo', 'svc', '--type', 'site'];
    const text = await target.run(args);
    const json = JSON.parse((await target.run([...args, '--format', 'json'])).stdout);

    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stderr, /^Note: --type is not used: .*"library" for Svc/mu);
    assert.equal(json.owners[0].warnings.at(-1).code, 'usage.unused-option');
    assert.equal(json.owners[0].result.repository.type, 'library');
  });

  test('says that an unknown type may decide whether the repository is managed', async () => {
    const target = fixture(
      'owner: acme\ntypes: { frozen: { manage: false } }\nrepos: { kept: { manage: true } }\n',
      {},
    );
    const warning = /whether it is managed also depends on the type/u;

    assert.match((await target.run(['inspect', 'config', '--repo', 'svc'])).stdout, warning);
    assert.doesNotMatch(
      (await target.run(['inspect', 'config', '--repo', 'kept'])).stdout,
      warning,
    );
  });

  test('adds the repository to the JSON document and leaves the rest as it was', async () => {
    const target = fixture(configuration, {});
    const base = ['inspect', 'config', '--owner', 'acme', '--format', 'json'];
    const without = JSON.parse((await target.run(base)).stdout);
    const asked = JSON.parse((await target.run([...base, '--repo', 'svc'])).stdout);

    assert.deepEqual(Object.keys(without.owners[0].result), ['resolved']);
    assert.deepEqual(asked.owners[0].result.resolved, without.owners[0].result.resolved);
    assert.deepEqual(asked.owners[0].result.repository, {
      name: 'svc',
      typeUnknown: true,
      managed: true,
      policy: { features: { wiki: false } },
      origins: { 'features.wiki': [{ layer: 'defaults', file: 'octoform.yml' }] },
    });
  });

  test('prints the whole configuration as before without --repo', async () => {
    const target = fixture(configuration, {});
    const run = await target.run(['inspect', 'config']);
    const expected = loadConfig(join(target.dir, 'octoform.yml'))
      .owners.map((scope) => `=== ${scope.owner} ===\n${JSON.stringify(scope, null, 2)}\n\n`)
      .join('');

    assert.equal(run.stdout, expected);
  });

  test('refuses what it cannot answer', async () => {
    const target = fixture(configuration, {});
    const cases: Array<[string[], string]> = [
      [['--repo', 'svc'], 'usage.missing-value'],
      [['--type', 'library'], 'usage.unused-option'],
      [['--repo', 'acme/svc', '--type', 'libary'], 'config.unknown-selection'],
    ];
    for (const [args, code] of cases) {
      const run = await target.run(['inspect', 'config', ...args, '--format', 'json']);
      assert.equal(run.status, 2, run.stderr);
      assert.equal(JSON.parse(run.stdout).error.code, code);
    }
  });

  test('prints no control character of a file name, a key, a value or an argument', async () => {
    const odd = 'odd\u202ename.yml';
    const target = fixture(`owner: acme\nimports: ["odd\\u202ename.yml"]\n`, {});
    writeFileSync(
      join(target.dir, odd),
      'defaults:\n  properties: { "a\\e[2J": "b\\nfrom nowhere" }\n  repo: { description: "\\x9b" }\n',
      'utf8',
    );
    const run = await target.run(['inspect', 'config', '--repo', 'r\u001b[31m']);

    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stdout, /[^\P{Cc}\n]|\u202e/u);
    assert.match(run.stdout, /in odd\\u202ename\.yml$/mu);
    assert.match(run.stdout, /properties\.a\\x1b\[2J: b\\x0afrom nowhere/u);
  });
});
