/** The exit classes and the machine-readable output a script relies on. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

function repository(settings: Record<string, unknown> = {}): FakeRepository {
  return { settings: { has_wiki: true, ...settings }, properties: {}, rulesets: [] };
}

function organization(
  repos: Record<string, FakeRepository> = { alpha: repository() },
  extra: Partial<FakeOwner> = {},
): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos,
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...extra,
  };
}

const person = (): FakeOwner => ({ ...organization(), kind: 'user' });

const wikiOff = 'owner: acme\ndefaults: { features: { wiki: false } }\n';

const twoOwners =
  'version: 1\ndefaults: { features: { wiki: false } }\nowners:\n  acme:\n  globex:\n';

function one(config = wikiOff, owner: FakeOwner = organization()): Fixture {
  return fixture(config, { acme: owner });
}

function two(): Fixture {
  return fixture(twoOwners, {
    acme: organization(),
    globex: organization({ beta: repository() }, { id: 12 }),
  });
}

async function failing(
  target: Fixture,
  failures: Record<string, number>,
  args: string[],
): Promise<CliRun> {
  target.edit((state) => {
    state.failures = failures;
  });
  return await target.run(args);
}

function status(run: CliRun, expected: number): void {
  assert.equal(run.status, expected, run.stdout + run.stderr);
}

interface Document {
  schemaVersion: number;
  octoformVersion: string;
  command: string;
  exitCode: number;
  error?: { code: string; message: string };
  owners?: Array<{
    owner: string;
    exitCode?: number;
    result?: object;
    error?: { code: string; message: string };
  }>;
}

/** The whole of stdout, which has to be one JSON document. */
function document(run: CliRun): Document {
  return JSON.parse(run.stdout) as Document;
}

const typed = `owner: acme
classify:
  property: kind
  rules: [{ type: lib, when: { visibility: public } }]
types: { lib: { features: { wiki: false } }, spare: {} }
`;

const PROPERTY_VALUES = 'GET /orgs/acme/properties/values';

describe('exit classes', { concurrency: true }, () => {
  test('usage: broken YAML, in every command that loads it', async () => {
    const target = one('owner: [unclosed\n');
    for (const args of [['plan'], ['config', 'validate'], ['inspect', 'config']]) {
      status(await target.run(args), 2);
    }
    status(await target.run(['config', 'migrate', '--config', 'absent.yml']), 2);
  });

  test('usage: commands that have nothing they could do for this owner', async () => {
    status(await one(typed, person()).run(['properties', 'sync']), 2);
    status(await one().run(['properties', 'sync']), 2);
    status(await one('owner: acme\nclassify: { property: kind }\n').run(['properties', 'sync']), 2);
    status(await one(typed, person()).run(['classify', '--apply']), 2);
    status(await one(wikiOff, person()).run(['inspect', 'members']), 2);
    status(await one().run(['members', 'invite', '--user', 'x', '--role', 'boss']), 2);
  });

  test('authentication: an owner the token is refused for', async () => {
    const refused = { 'GET /orgs/acme/repos': 403 };
    for (const args of [['plan'], ['audit'], ['apply', '--yes']]) {
      status(await failing(one(), refused, args), 3);
    }
    status(await failing(two(), refused, ['plan']), 3);
  });

  test('failed outranks authentication, which outranks blocked', async () => {
    const refused = 'GET /orgs/acme/repos';
    status(
      await failing(two(), { [refused]: 403, 'PATCH /repos/globex/beta': 422 }, ['apply', '--yes']),
      5,
    );
    status(await failing(two(), { [refused]: 403, 'GET /repos/globex/beta': 500 }, ['plan']), 3);
    status(await failing(two(), { [refused]: 500 }, ['plan']), 5);
  });

  test('a repository that cannot be read is class 4 for plan and apply', async () => {
    const unreadable = { 'GET /repos/acme/alpha': 500 };
    status(await failing(one(), unreadable, ['plan']), 4);

    const applied = await failing(one(), unreadable, ['apply', '--yes']);
    status(applied, 4);
    assert.match(applied.stdout, /alpha: /);
    assert.doesNotMatch(applied.stdout, /already matches/);

    const partly = one(wikiOff, organization({ alpha: repository(), beta: repository() }));
    const run = await failing(partly, unreadable, ['apply', '--yes']);
    status(run, 4);
    assert.match(run.stdout, /could not be examined/);
    assert.equal(run.writes.length, 1);
  });

  test('unreadable property values are class 4 for audit and classify', async () => {
    const refused = { [PROPERTY_VALUES]: 403 };
    status(await failing(one(typed), refused, ['audit']), 4);
    status(await failing(one(typed), refused, ['classify']), 4);
  });

  test('a lost property values page stops classify before it writes anything', async () => {
    const target = one(typed);
    target.edit((state) => {
      state.emptyAnswers = [PROPERTY_VALUES];
    });

    const run = await target.run(['classify', '--apply', '--yes']);

    status(run, 5);
    assert.match(run.stderr, /without a body/);
    assert.deepEqual(run.writes, []);
  });

  test('a lost repository listing is a failure, not an owner without repositories', async () => {
    const target = one();
    target.edit((state) => {
      state.emptyAnswers = ['GET /orgs/acme/repos'];
    });

    const run = await target.run(['plan']);

    status(run, 5);
    assert.match(run.stderr, /without a body/);
    assert.doesNotMatch(run.stdout, /No repositories/);
  });

  test('a declined confirmation is changes pending, also when stdin just ends', async () => {
    const run = await one().run(['apply']);
    status(run, 1);
    assert.deepEqual(run.writes, []);
  });

  test('an unexpected error is failed, with its message', async () => {
    /** A name longer than any file system takes. */
    const run = await one().run(['plan', '--out', 'x'.repeat(300)]);
    status(run, 5);
    assert.match(run.stderr, /unexpected/i);
    assert.doesNotMatch(run.stderr, /^ {4}at /m);
  });

  for (const [name, failure, code] of [
    ['a failed write', { 'PATCH /repos/acme/alpha': 422 }, 5],
    ['a refused owner', { 'GET /orgs/acme/repos': 403 }, 3],
  ] as const) {
    test(`--fail-fast stops after ${name} and names the owners not run`, async () => {
      const run = await failing(two(), failure, ['apply', '--yes', '--fail-fast']);
      status(run, code);
      assert.ok(!run.requests.some((request) => request.path.startsWith('/repos/globex')));
      assert.match(run.stderr, /not run[^\n]*globex/i);
    });
  }
});

describe('selectors', { concurrency: true }, () => {
  test('--repo naming a repository nobody selected has is a usage error', async () => {
    for (const args of [['plan'], ['apply', '--yes'], ['audit'], ['inspect', 'capabilities']]) {
      for (const target of [one(), two()]) {
        const run = await target.run([...args, '--repo', 'nothing']);
        status(run, 2);
        assert.match(run.stderr, /nothing/);
      }
    }
    status(await two().run(['plan', '--repo', 'beta']), 1);
    status(await two().run(['plan', '--repo', 'acme/beta']), 2);
  });

  test('--repo naming an excluded or archived repository says which', async () => {
    const excluded = one(`${wikiOff}exclude: { repos: [alpha] }\n`);
    const run = await excluded.run(['plan', '--repo', 'alpha']);
    status(run, 0);
    assert.match(run.stderr, /alpha.*excluded/);

    const archived = one(wikiOff, organization({ alpha: repository({ archived: true }) }));
    const planned = await archived.run(['plan', '--repo', 'alpha']);
    status(planned, 0);
    assert.match(planned.stdout, /archived[^\n]*alpha/i);
  });

  test('audit limits itself to the repository asked for', async () => {
    const target = one('owner: acme\n', organization({ alpha: repository(), beta: repository() }));
    const run = await target.run(['audit', '--repo', 'alpha']);
    status(run, 1);
    assert.doesNotMatch(run.stdout, /beta/);
  });

  test('--type must be declared or used, and may match nothing', async () => {
    const unknown = await one(typed).run(['plan', '--type', 'nope']);
    status(unknown, 2);
    assert.match(unknown.stderr, /nope/);
    for (const args of [['plan'], ['apply', '--yes']]) {
      const run = await one(typed).run([...args, '--type', 'spare']);
      status(run, 0);
      assert.match(run.stdout, /No repositories match\./);
    }
  });
});

describe('archived repositories', { concurrency: true }, () => {
  const owner = (): FakeOwner =>
    organization({ alpha: repository(), old: repository({ archived: true }) });

  test('plan, apply and audit say they were skipped', async () => {
    for (const args of [['plan'], ['apply', '--yes'], ['audit']]) {
      const run = await one(wikiOff, owner()).run(args);
      assert.match(run.stdout, /1 archived repositor[^\n]*skipped[^\n]*old/i);
    }
    const run = await one(wikiOff, owner()).run(['plan', '--format', 'json']);
    const data = document(run).owners?.[0]?.result as { skipped: unknown };
    assert.deepEqual(data.skipped, [{ repo: 'old', reason: 'archived' }]);
  });

  test('a policy that unarchives one is planned as before', async () => {
    const config = 'owner: acme\ndefaults: { repo: { archived: false } }\n';
    const run = await one(config, owner()).run(['plan']);
    status(run, 1);
    assert.match(run.stdout, /repo\.archived/);
    assert.doesNotMatch(run.stdout, /skipped/);
  });
});

describe('--format json', { concurrency: true }, () => {
  test('one owner is a list of one, with everything else on stderr', async () => {
    const run = await one().run(['plan', '--repo', 'alpha', '--format', 'json']);
    status(run, 1);
    const found = document(run);
    assert.deepEqual(Object.keys(found), [
      'schemaVersion',
      'octoformVersion',
      'command',
      'exitCode',
      'warnings',
      'owners',
    ]);
    assert.equal(found.exitCode, 1);
    assert.deepEqual(
      found.owners?.map((entry) => entry.owner),
      ['acme'],
    );
    assert.deepEqual(Object.keys(found.owners?.[0]?.result ?? {}), [
      'changes',
      'blocked',
      'errors',
      'scanned',
    ]);
    assert.match(run.stderr, /Scope:/);
  });

  for (const [args, command] of [
    [['plan'], 'plan'],
    [['inspect', 'capabilities'], 'inspect capabilities'],
    [['inspect', 'members'], 'inspect members'],
    [['inspect', 'config'], 'inspect config'],
  ] as const) {
    test(`${command} prints one document for several owners`, async () => {
      const target = two();
      target.edit((state) => {
        state.failures = {
          'GET /orgs/acme/members': 500,
          'GET /orgs/acme/repos': 500,
          'GET /orgs/acme': 500,
        };
      });
      const run = await target.run([...args, '--format', 'json']);
      const found = document(run);
      assert.equal(found.command, command);
      assert.equal(found.exitCode, run.status);
      assert.equal(found.owners?.length, 2);
      if (command === 'plan' || command === 'inspect members') {
        assert.equal(found.owners?.[0]?.owner, 'acme');
        assert.match(found.owners?.[0]?.error?.message ?? '', /500|forced/);
      }
    });
  }

  test('a single owner that fails is still one document', async () => {
    const run = await failing(one(), { 'GET /orgs/acme/repos': 500 }, ['plan', '--format', 'json']);
    status(run, 5);
    const [entry] = document(run).owners ?? [];
    assert.equal(entry?.owner, 'acme');
    assert.equal(entry?.error?.code, 'github.unavailable');
  });

  test('an owner a command cannot serve, or one not run, is in the document', async () => {
    const personal = await one(wikiOff, person()).run(['inspect', 'members', '--format', 'json']);
    status(personal, 2);
    assert.match(document(personal).owners?.[0]?.error?.message ?? '', /personal account/);

    const stopped = await failing(two(), { 'GET /orgs/acme/repos': 500 }, [
      'plan',
      '--format',
      'json',
      '--fail-fast',
    ]);
    const { owners = [] } = document(stopped);
    assert.deepEqual(
      owners.map((entry) => entry.owner),
      ['acme', 'globex'],
    );
    assert.equal(owners[1]?.error?.code, 'run.not-attempted');
    assert.equal(owners[1]?.exitCode, undefined);
  });
});

describe('writes that follow what GitHub holds', { concurrency: true }, () => {
  test('a rename is followed under the name GitHub gives it', async () => {
    const target = one(
      `owner: acme
repos:
  old: { repo: { name: new name, rename_from: [old], topics: [a] } }
`,
      organization({ old: repository() }),
    );
    const run = await target.run(['apply', '--yes']);
    status(run, 0);
    assert.equal(run.writes[1]?.path, '/repos/acme/new-name/topics');
  });

  test('a renamed team has its members read under the slug it still has', async () => {
    const teams = { old: { id: 1, name: 'old', members: { ana: 'member' } } };
    const target = one(
      `owner: acme
organization:
  teams:
    core: { name: old, rename_from: [old], membership: { members: [ana] } }
`,
      organization({}, { teams }),
    );
    const run = await target.run(['plan']);
    assert.doesNotMatch(run.stdout, /could not read/);
    assert.ok(run.requests.some((request) => request.path === '/orgs/acme/teams/old/members'));
  });
});

/** A copy of the published entry point over a build made up for one case. */
function installed(
  cli: string | undefined,
  stale: boolean,
  nodeVersion?: string,
  args: string[] = [],
) {
  const root = mkdtempSync(join(tmpdir(), 'octoform-bin-'));
  for (const folder of ['bin', 'src', 'dist']) mkdirSync(join(root, folder));
  for (const file of ['octoform.js', 'refusal.js'])
    copyFileSync(join('bin', file), join(root, 'bin', file));
  writeFileSync(join(root, 'package.json'), '{"type":"module","version":"0.0.0"}');
  writeFileSync(join(root, 'src', 'cli.ts'), '');
  if (cli !== undefined) writeFileSync(join(root, 'dist', 'cli.js'), cli);
  const when = new Date(Date.now() + (stale ? 60_000 : -60_000));
  utimesSync(join(root, 'src', 'cli.ts'), when, when);
  const flags: string[] = [];
  if (nodeVersion !== undefined) {
    writeFileSync(
      join(root, 'pretend.mjs'),
      `Object.defineProperty(process, 'versions', { value: { node: '${nodeVersion}' } });`,
    );
    flags.push('--import', pathToFileURL(join(root, 'pretend.mjs')).href);
  }
  return spawnSync(process.execPath, [...flags, join(root, 'bin', 'octoform.js'), ...args], {
    encoding: 'utf8',
  });
}

test('the entry point refuses a Node older than the package declares', () => {
  const { engines } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    engines: { node: string };
  };
  const minimum = Number(/^>=(\d+)$/.exec(engines.node)?.[1]);
  const cli = 'export async function main() { return 0; }';

  const refused = installed(cli, false, `${minimum - 1}.99.0`);
  assert.equal(refused.status, 2, refused.stderr);
  assert.match(refused.stderr, new RegExp(`requires Node\\.js ${minimum} or newer`));

  const accepted = installed(cli, false, `${minimum}.0.0`);
  assert.equal(accepted.status, 0, accepted.stderr);
});

test('the published entry point never exits 1 on its own account', () => {
  const stale = installed('export async function main() { return 0; }', true);
  assert.equal(stale.status, 2, stale.stderr);
  assert.equal(installed(undefined, false).status, 2);

  const rejected = installed('export async function main() { throw new Error("boom"); }', false);
  assert.equal(rejected.status, 5, rejected.stderr);
  assert.match(rejected.stderr, /boom/);
  assert.match(rejected.stderr, /unexpected/i);
  assert.doesNotMatch(rejected.stderr, /^ {4}at /m);

  assert.equal(installed('import "./absent.js";', false).status, 5);
});

test('the entry point names why it refused to start in the document', () => {
  const cli = 'export async function main() { return 0; }';
  const args = ['plan', '--format', 'json'];
  for (const [run, code] of [
    [installed(cli, false, '1.0.0', args), 'run.unsupported-node'],
    [installed(cli, true, undefined, args), 'run.stale-build'],
  ] as const) {
    assert.equal(run.status, 2, run.stderr);
    const document = JSON.parse(run.stdout) as { error: { code: string } };
    assert.equal(document.error.code, code);
  }
});
