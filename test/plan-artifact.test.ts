/**
 * Every way a saved plan can be refused, and the one way it is accepted.
 *
 * Verification takes the identities it checks against as data rather than a
 * client, so all of this runs offline: each rejection path is a real assertion
 * instead of something only a live run would ever reach.
 */

import assert from 'node:assert/strict';
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { after, test } from 'node:test';
import {
  DEFAULT_PLAN_EXPIRY_MINUTES,
  buildPlanArtifact,
  writePlanArtifact,
  readPlanArtifact,
  verifyPlanArtifact,
} from '../src/config/plan-artifact.js';
import { structuralDigest } from '../src/config/digest.js';
import { ConfigError, loadConfigWithSources } from '../src/config/resolve.js';
import { UNREADABLE } from '../src/config/sentinels.js';
import { planRepo } from '../src/core/plan.js';
import { fixture } from './support/cli-harness.js';
import { capability } from '../src/github/capabilities.js';
import type {
  Change,
  PlanArtifact,
  PlanIdentity,
  PlanResult,
  RepoDetail,
} from '../src/types/index.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-plan-artifact-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const OPTIONS = {
  rulesetCapability: capability('supported', 'assumed in this suite', 'permission'),
  ownerKind: 'org' as const,
};

const ACTOR = 'an-actor';
const CONFIG = `
version: 1
owners:
  account:
    defaults:
      features: { issues: true }
`;

let counter = 0;

function write(name: string, content: string): string {
  const path = join(dir, name);
  writeFileSync(path, content, 'utf8');
  return path;
}

const observed: RepoDetail = {
  name: 'thing',
  visibility: 'public',
  archived: false,
  default_branch: 'main',
  description: null,
  homepage: null,
  topics: [],
  settings: { 'features.issues': false },
};

/** A saved plan for one owner, and the identities that make it valid. */
function saved(content = CONFIG): {
  artifact: PlanArtifact;
  identity: PlanIdentity;
  path: string;
} {
  const path = write(`config-${counter++}.yml`, content);
  const { config, sourceDigests } = loadConfigWithSources(path);
  const changes = planRepo('account', observed, { features: { issues: true } }, OPTIONS);
  const results = new Map<string, PlanResult>([
    ['account', { changes, blocked: [], errors: [], scanned: 1 }],
  ]);

  const artifact = buildPlanArtifact(
    ACTOR,
    path,
    sourceDigests,
    config.owners,
    results,
    new Map([['account', 7]]),
    '0.0.0-test',
  );
  return { artifact, identity: { actor: ACTOR, ownerIds: new Map([['account', 7]]) }, path };
}

test('a plan built and checked against the same world is accepted', () => {
  const { artifact, identity } = saved();
  assert.deepEqual(verifyPlanArtifact(artifact, identity), { valid: true });
  assert.equal(artifact.actor, ACTOR);
  assert.equal(artifact.owners[0]?.id, 7);
  assert.equal(artifact.owners[0]?.changes.length, 1);
});

test('a plan expires, and the default window is the documented one', () => {
  const { artifact, identity } = saved();
  const window = Date.parse(artifact.expiresAt) - Date.parse(artifact.observedAt);
  assert.equal(window, DEFAULT_PLAN_EXPIRY_MINUTES * 60_000);

  const expired = { ...artifact, expiresAt: new Date(Date.now() - 1000).toISOString() };
  assert.deepEqual(verifyPlanArtifact(expired, identity), {
    valid: false,
    reason: 'expired',
    detail: `the plan expired at ${expired.expiresAt}`,
  });
});

test('a plan written against another schema version is refused', () => {
  const { artifact, identity } = saved();
  const fromTheFuture = { ...artifact, schemaVersion: 2 } as unknown as PlanArtifact;
  const result = verifyPlanArtifact(fromTheFuture, identity);
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'unsupported-schema-version');
});

test('a plan produced by another actor is refused, naming both identities', () => {
  const { artifact, identity } = saved();
  const result = verifyPlanArtifact(artifact, { ...identity, actor: 'somebody-else' });
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'actor-mismatch');
  assert.match(String(result.valid === false && result.detail), /an-actor[\s\S]*somebody-else/);
});

test('a token that exposes no login is refused rather than treated as a match', () => {
  const { artifact, identity } = saved();
  const result = verifyPlanArtifact(artifact, { ...identity, actor: undefined });
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'actor-mismatch');
});

test('an owner that now resolves to a different account is refused', () => {
  const { artifact, identity } = saved();
  const result = verifyPlanArtifact(artifact, {
    ...identity,
    ownerIds: new Map([['account', 99]]),
  });
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'owner-identity-mismatch');
});

test('an owner that cannot be resolved at all is refused, not skipped', () => {
  const { artifact, identity } = saved();
  const result = verifyPlanArtifact(artifact, { ...identity, ownerIds: new Map() });
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'owner-identity-mismatch');
});

test('a source file edited since the plan was made is refused, naming the file', () => {
  const { artifact, identity, path } = saved();
  writeFileSync(path, `${CONFIG}\n# a comment is still a change to the file\n`, 'utf8');

  const result = verifyPlanArtifact(artifact, identity);
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'source-digest-mismatch');
  assert.ok(String(result.valid === false && result.detail).includes(path));
});

test('a configuration that no longer resolves the same way is refused', () => {
  const { artifact, identity } = saved();
  const tampered = { ...artifact, configDigest: 'not-the-digest-this-configuration-produces' };

  const result = verifyPlanArtifact(tampered, identity);
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'config-digest-mismatch');
});

test('a configuration that has since become unreadable is refused, not ignored', () => {
  const { artifact, identity, path } = saved();
  rmSync(path);

  const result = verifyPlanArtifact(artifact, identity);
  assert.equal(result.valid, false);
  assert.equal(result.valid === false && result.reason, 'source-digest-mismatch');
});

test('building a plan without an authenticated actor fails rather than recording none', () => {
  assert.throws(
    () => buildPlanArtifact(undefined, 'octoform.yml', {}, [], new Map(), new Map(), '0.0.0-test'),
    ConfigError,
  );
});

test('a plan file that is missing or is not JSON fails with the path', () => {
  assert.throws(() => readPlanArtifact(join(dir, 'no-such-plan.json')), /Cannot read plan file/);
  const notJson = write('not-a-plan.json', 'this is not JSON\n');
  assert.throws(() => readPlanArtifact(notJson), /is not valid JSON/);
});

function build(change: Partial<Change>, configPath?: string): PlanArtifact {
  const path = write(`config-${counter++}.yml`, CONFIG);
  const { config, sourceDigests } = loadConfigWithSources(path);
  const changes = [
    { id: 'account#x', owner: 'account', key: 'x', prerequisites: [], ...change } as Change,
  ];
  return buildPlanArtifact(
    ACTOR,
    configPath ?? path,
    sourceDigests,
    config.owners,
    new Map([['account', { changes, blocked: [], errors: [], scanned: 0 }]]),
    new Map([['account', 7]]),
    '0.0.0-test',
  );
}

test('a saved change is the change a reader gets back', () => {
  const artifact = build({
    from: undefined,
    to: UNREADABLE,
    payload: { kept: [1, undefined], dropped: undefined },
  });
  const [change] = artifact.owners[0]?.changes ?? [];
  assert.equal(change?.from, null);
  assert.equal(change?.to, '(unreadable)');
  assert.deepEqual(change?.payload, { kept: [1, null] });
  assert.deepEqual(JSON.parse(JSON.stringify(artifact)), artifact);
});

for (const [name, value] of [
  ['Map', new Map()],
  ['Set', new Set()],
  ['function', () => 1],
  ['class instance', new Date()],
] as const) {
  test(`a ${name} left in a change is refused rather than lost`, () => {
    assert.throws(() => build({ payload: { context: value } }), /account#x/);
  });
}

test('the configuration path is saved absolute', () => {
  const path = write(`config-${counter++}.yml`, CONFIG);
  const artifact = build({}, relative(process.cwd(), path));
  assert.equal(artifact.configPath, path);
});

test('a plan from another octoform version is refused when the version is given', () => {
  const { artifact, identity } = saved();
  assert.deepEqual(verifyPlanArtifact(artifact, { ...identity, octoformVersion: '0.0.0-test' }), {
    valid: true,
  });
  const result = verifyPlanArtifact(artifact, { ...identity, octoformVersion: '9.9.9' });
  assert.equal(result.valid === false && result.reason, 'octoform-version-mismatch');
});

test('a JSON file that is not a plan is refused as one', () => {
  const { artifact } = saved();
  for (const content of [
    null,
    [],
    {},
    { ...artifact, owners: {} },
    { ...artifact, expiresAt: 'soon' },
    { ...artifact, owners: [{ login: 'account', id: 7, changes: [null], blocked: [] }] },
  ]) {
    const path = write(`bad-${counter++}.json`, JSON.stringify(content));
    assert.throws(() => readPlanArtifact(path), ConfigError, JSON.stringify(content));
  }
});

const fresh = (): string => mkdtempSync(join(dir, 'out-'));

test('a saved plan replaces the old file as a whole and leaves nothing beside it', () => {
  const folder = fresh();
  const out = join(folder, 'plan.json');
  writeFileSync(out, 'old');
  linkSync(out, join(folder, 'before'));
  writePlanArtifact(out, saved().artifact);
  assert.equal(readFileSync(join(folder, 'before'), 'utf8'), 'old');
  assert.match(readFileSync(out, 'utf8'), /"schemaVersion"/);
  assert.deepEqual(readdirSync(folder).sort(), ['before', 'plan.json']);
});

const unwritable = (reason: RegExp) => (error: unknown) => {
  assert.ok(error instanceof ConfigError);
  assert.equal(error.code, 'plan.unwritable');
  assert.match(error.message, reason);
  assert.doesNotMatch(error.message, /\.tmp/);
  return true;
};

test('a directory is refused and nothing is written', () => {
  const folder = fresh();
  mkdirSync(join(folder, 'plan.json'));
  assert.throws(
    () => writePlanArtifact(join(folder, 'plan.json'), saved().artifact),
    unwritable(/it is a directory/),
  );
  assert.deepEqual(readdirSync(folder), ['plan.json']);
  assert.deepEqual(readdirSync(join(folder, 'plan.json')), []);
});

test('a missing folder is named as it was given', () => {
  const folder = join(fresh(), 'absent');
  assert.throws(
    () => writePlanArtifact(join(folder, 'plan.json'), saved().artifact),
    (error: ConfigError) => {
      assert.ok(error.message.includes(`there is no folder ${folder}.`), error.message);
      return unwritable(/no folder/)(error);
    },
  );
});

test(
  'a saved plan is readable by its owner only, whatever the old file allowed',
  { skip: process.platform === 'win32' },
  () => {
    const out = join(fresh(), 'plan.json');
    writeFileSync(out, 'old');
    chmodSync(out, 0o644);
    writePlanArtifact(out, saved().artifact);
    assert.equal(statSync(out).mode & 0o777, 0o600);
  },
);

test('a symbolic link is refused, and neither it nor its target changes', (t) => {
  const folder = fresh();
  const elsewhere = join(folder, 'elsewhere');
  const out = join(folder, 'plan.json');
  writeFileSync(elsewhere, 'untouched');
  try {
    symlinkSync(elsewhere, out);
  } catch {
    t.skip('this system does not allow creating a symbolic link');
    return;
  }
  assert.throws(() => writePlanArtifact(out, saved().artifact), unwritable(/symbolic link/));
  assert.equal(readFileSync(elsewhere, 'utf8'), 'untouched');
  assert.equal(lstatSync(out).isSymbolicLink(), true);
  assert.deepEqual(readdirSync(folder).sort(), ['elsewhere', 'plan.json']);
});

test('plan --out --expires-in 5 saves a plan that expires five minutes after the observation and is refused after that', async () => {
  const target = fixture(
    'version: 1\nowners:\n  acme:\n    defaults: { features: { wiki: false } }\n',
    {
      acme: {
        id: 11,
        kind: 'org',
        settings: {},
        repos: { alpha: { settings: { has_wiki: true }, properties: {}, rulesets: [] } },
        properties: {},
        rulesets: [],
        teams: {},
        roles: [],
      },
    },
  );

  const planned = await target.run(['plan', '--out', 'plan.json', '--expires-in', '5']);
  assert.equal(planned.status, 1, planned.stdout + planned.stderr);
  const { observedAt, expiresAt } = JSON.parse(
    readFileSync(join(target.dir, 'plan.json'), 'utf8'),
  ) as PlanArtifact;
  assert.equal(Date.parse(expiresAt) - Date.parse(observedAt), 5 * 60_000);

  target.edit((state) => {
    state.minutesLater = 6;
  });
  const late = await target.run(['apply', '--plan', 'plan.json', '--yes', '--format', 'json']);

  assert.equal(late.status, 2, late.stdout + late.stderr);
  assert.equal((JSON.parse(late.stdout) as { error: { code: string } }).error.code, 'plan.expired');
  assert.deepEqual(late.writes, []);
});

test('the digest of a configuration ignores key order and nothing else', () => {
  assert.equal(structuralDigest({ a: 1, b: [2, 3] }), structuralDigest({ b: [2, 3], a: 1 }));
  for (const [first, second] of [
    [[1, 2], [12]],
    [{ a: 1, b: 2 }, { a: '1,"b":2' }],
    [
      [1, 2],
      [2, 1],
    ],
    [null, 'null'],
  ]) {
    assert.notEqual(structuralDigest(first), structuralDigest(second), JSON.stringify(first));
  }
});
