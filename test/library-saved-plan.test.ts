/** A plan saved and applied by a program that uses the library. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRequest } from './support/fake-github.js';
import type { LibraryCall, LibraryRun } from './support/types.js';

const harmless = 'owner: acme\ndefaults: { features: { wiki: false } }\n';
const removing = `owner: acme
defaults:
  features: { wiki: false }
  labels: [{ name: obsolete, mode: absent }]
`;

function organization(): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: {
      alpha: {
        settings: { has_wiki: true },
        properties: {},
        rulesets: [],
        labels: [{ name: 'obsolete', color: 'cccccc' }],
      },
    },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const target = (config = harmless): Fixture => fixture(config, { acme: organization() });

/** Call the library in a process of its own, against the fixture's GitHub. */
function library(held: Fixture, call: LibraryCall, input = ''): LibraryRun {
  const before = held.state().requests.length;
  const child = spawnSync(
    process.execPath,
    [
      '--import',
      new URL('./support/fake-github.js', import.meta.url).href,
      fileURLToPath(new URL('./support/run-library.js', import.meta.url)),
      JSON.stringify(call),
    ],
    {
      cwd: held.dir,
      input,
      encoding: 'utf8',
      env: {
        ...process.env,
        FAKE_GITHUB_STATE: join(held.dir, 'github.json'),
        GITHUB_TOKEN: 'fake-token',
        GH_TOKEN: undefined,
      },
    },
  );
  assert.equal(child.status, 0, child.stderr);
  const outcome = JSON.parse(readFileSync(join(held.dir, 'library.json'), 'utf8')) as LibraryRun;
  const writes = held
    .state()
    .requests.slice(before)
    .filter((request: FakeRequest) => request.method !== 'GET' && request.path !== '/graphql');
  return { ...outcome, writes, stdout: child.stdout, stderr: child.stderr };
}

const save = (held: Fixture, expiryMinutes?: number): LibraryRun =>
  library(held, {
    name: 'savePlan',
    options: expiryMinutes === undefined ? {} : { expiryMinutes },
  });

const apply = (
  held: Fixture,
  options: { yes: boolean; allowDestructive?: boolean; configPath?: string } = { yes: true },
  listen = false,
  input?: string,
): LibraryRun => library(held, { name: 'applySavedPlan', options, listen }, input);

function silent(run: LibraryRun): void {
  assert.equal(run.stdout, '');
  assert.equal(run.stderr, '');
}

function refused(run: LibraryRun, code: string): void {
  silent(run);
  assert.equal(run.applied?.status, 2);
  assert.equal(run.applied?.error?.code, code);
  assert.deepEqual(run.applied?.owners, []);
  assert.deepEqual(run.writes, []);
}

describe('a saved plan through the library', { concurrency: true }, () => {
  test('is saved and applied without printing anything', () => {
    const held = target();

    const saved = save(held);
    silent(saved);
    assert.deepEqual(saved.writes, []);
    assert.deepEqual(
      saved.saved?.owners.map(({ owner, plan }) => [owner, plan.changes.map(({ key }) => key)]),
      [['acme', ['features.wiki']]],
    );
    assert.deepEqual(
      saved.saved?.artifact,
      JSON.parse(readFileSync(join(held.dir, 'plan.json'), 'utf8')),
    );

    const applied = apply(held);
    silent(applied);
    assert.equal(applied.applied?.status, 0);
    assert.equal(applied.applied?.owners[0]?.result?.outcomes[0]?.outcome, 'applied');
    assert.deepEqual(
      applied.writes.map(({ method, path }) => `${method} ${path}`),
      ['PATCH /repos/acme/alpha'],
    );
  });

  test('saved by the library is applied by the command line', async () => {
    const held = target();
    save(held);

    const run = await held.run(['apply', '--plan', 'plan.json', '--yes']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.equal(run.writes.length, 1);
  });

  test('saved by the command line is applied by the library', async () => {
    const held = target();
    await held.run(['plan', '--out', 'plan.json']);

    const applied = apply(held);

    assert.equal(applied.applied?.status, 0);
    assert.equal(applied.writes.length, 1);
  });

  test('says what it does through the io it is given', () => {
    const held = target();
    save(held);

    const applied = apply(held, { yes: true }, true);

    silent(applied);
    assert.match(applied.said.join('\n'), /1 change\(s\) to apply from plan\.json/);
  });

  test('is refused when GitHub has moved since', () => {
    const held = target();
    save(held);
    held.edit((state) => {
      const repo = state.owners.acme?.repos.alpha;
      if (repo) repo.settings.has_wiki = false;
    });

    refused(apply(held), 'plan.stale');
  });

  test('is refused once it has expired', () => {
    const held = target();
    save(held, 5);
    held.edit((state) => {
      state.minutesLater = 6;
    });

    refused(apply(held), 'plan.expired');
  });

  test('is refused when the configuration has changed', () => {
    const held = target();
    save(held);
    writeFileSync(join(held.dir, 'octoform.yml'), removing, 'utf8');

    refused(apply(held), 'plan.source-digest-mismatch');
  });

  test('is refused for another configuration, and says why only to the io', () => {
    const held = target();
    save(held);
    const options = { yes: true, configPath: 'other.yml' };

    refused(apply(held, options), 'usage.invalid-value');
    const heard = apply(held, options, true);
    silent(heard);
    assert.match(heard.said.join('\n'), /Refusing to apply/);
  });

  test('needs permission for a destructive change', () => {
    const held = target(removing);
    save(held);

    const run = apply(held);

    silent(run);
    assert.equal(run.applied?.status, 4);
    assert.equal(run.applied?.owners[0]?.error?.code, 'run.needs-permission');
    assert.deepEqual(run.writes, []);
    const allowed = apply(held, { yes: true, allowDestructive: true });
    silent(allowed);
    assert.equal(allowed.applied?.status, 0);
  });

  test('applies nothing when there is nobody to ask, whatever standard input holds', () => {
    const held = target(removing);
    save(held);

    const run = apply(held, { yes: false }, false, 'acme\ny\n');

    silent(run);
    assert.equal(run.applied?.status, 1);
    assert.equal(run.applied?.owners[0]?.error?.code, 'run.declined');
    assert.match(run.applied?.owners[0]?.error?.message ?? '', /"yes" and "allowDestructive"/);
    assert.deepEqual(run.writes, []);
  });

  test('is not written when an owner cannot be planned', () => {
    const held = target();
    held.edit((state) => {
      state.failures['GET /orgs/acme/repos'] = 500;
    });

    const run = save(held);

    silent(run);
    assert.ok(run.thrown);
    assert.equal(existsSync(join(held.dir, 'plan.json')), false);
  });

  test('refuses an expiry that is not a positive integer', () => {
    const held = target();

    const run = save(held, 0);

    assert.equal(run.thrown?.code, 'usage.invalid-value');
    assert.equal(existsSync(join(held.dir, 'plan.json')), false);
  });
});
