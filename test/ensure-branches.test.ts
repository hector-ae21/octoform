/** `ensure_branches` naming what the default branch is declared to be called. */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { FakeRepository } from './support/fake-github.js';

const CONFIG = `owner: acme
defaults:
  default_branch: { name: main, rename_from: [master] }
  ensure_branches: [main, develop]
`;

function estate(defaultBranch: string, config = CONFIG, branches?: string[]): Fixture {
  const repo: FakeRepository = {
    ...(branches ? { branches } : {}),
    settings: { default_branch: defaultBranch },
    properties: {},
    rulesets: [],
  };
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { alpha: repo },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

test('the name the default branch is renamed to is brought by the rename', async () => {
  const target = estate('master');

  const planned = await target.run(['plan']);
  assert.equal(planned.status, 1, planned.stdout + planned.stderr);
  assert.doesNotMatch(planned.stdout, /ensure_branches\.main/);
  assert.match(planned.stdout, /ensure_branches\.develop/);

  const applied = await target.run(['apply', '--yes']);
  assert.equal(applied.status, 0, applied.stdout + applied.stderr);
  assert.equal(target.state().owners.acme?.repos.alpha?.settings.default_branch, 'main');
  assert.deepEqual(target.state().owners.acme?.repos.alpha?.branches, ['develop']);
});

test('a blocked rename is the only block for the name it would have brought', async () => {
  const run = await estate('trunk').run(['plan']);

  assert.equal(run.status, 4, run.stdout + run.stderr);
  assert.match(run.stdout, /default_branch\.name/);
  assert.doesNotMatch(run.stdout, /ensure_branches\.main/);
});

test('a blocked rename blocks the branches that would start from the new name', async () => {
  for (const defaultBranch of ['trunk', '']) {
    const run = await estate(defaultBranch).run(['plan']);

    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.match(run.stdout, /ensure_branches\.develop/);
    assert.match(run.stdout, /it branches from the default branch, which was not renamed/);
  }
});

test('a blocked rename leaves a branch planned when the new name is known to exist', async () => {
  const target = estate('trunk', CONFIG, ['main']);

  const applied = await target.run(['apply', '--yes']);

  assert.equal(applied.status, 4, applied.stdout + applied.stderr);
  assert.deepEqual(target.state().owners.acme?.repos.alpha?.branches, ['main', 'develop']);
});

const PUBLISHED = `${CONFIG}  pages: { build: branch, source: { branch: main }, https_enforced: true }
`;

test('the site of the renamed branch is published after the rename', async () => {
  const applied = await estate('master', PUBLISHED).run(['apply', '--yes']);

  assert.equal(applied.status, 0, applied.stdout + applied.stderr);
  const paths = applied.writes.map((request) => request.path);
  const renamed = paths.indexOf('/repos/acme/alpha/branches/master/rename');
  assert.ok(renamed >= 0 && renamed < paths.indexOf('/repos/acme/alpha/pages'), paths.join('\n'));
});

test('a blocked rename blocks the site of a branch not known to exist', async () => {
  const run = await estate('trunk', PUBLISHED).run(['apply', '--yes']);

  assert.equal(run.status, 4, run.stdout + run.stderr);
  assert.deepEqual(run.writes, []);
});

test('a blocked rename leaves the site of an existing branch planned', async () => {
  const run = await estate('trunk', PUBLISHED, ['main']).run(['apply', '--yes']);

  assert.ok(run.writes.some((request) => request.path === '/repos/acme/alpha/pages'));
});

test('what needs a branch that is blocked is blocked too', async () => {
  const config = `${CONFIG}  branch_protection:
    - { branch: develop, required_approvals: 1 }
  pages: { build: branch, source: { branch: develop } }
`;

  const run = await estate('trunk', config).run(['apply', '--yes']);

  assert.equal(run.status, 4, run.stdout + run.stderr);
  assert.deepEqual(run.writes, []);
});

test('what needs the renamed branch waits for the rename, and is blocked with it', async () => {
  const config = `${CONFIG}  branch_protection:\n    - { branch: main, required_approvals: 1 }\n`;
  const renamed = estate('master', config);
  const applied = await renamed.run(['apply', '--yes']);
  assert.equal(applied.status, 0, applied.stdout + applied.stderr);
  const paths = applied.writes.map((request) => request.path);
  assert.ok(
    paths.indexOf('/repos/acme/alpha/branches/master/rename') <
      paths.indexOf('/repos/acme/alpha/branches/main/protection'),
    paths.join('\n'),
  );

  const blocked = await estate('trunk', config).run(['plan']);
  assert.equal(blocked.status, 4, blocked.stdout + blocked.stderr);
  assert.match(blocked.stdout, /waits for default_branch\.name, which is blocked/);
});

/** An estate seeding one file on `branch`, with the local file it is seeded from. */
function seeding(branch: string, branches?: string[]): Fixture {
  const config = `${CONFIG}  files:
    - { path: NOTICE, from: ./notice.txt, mode: create-if-missing, branch: ${branch} }
`;
  const target = estate('trunk', config, branches);
  writeFileSync(join(target.dir, 'notice.txt'), 'notice\n', 'utf8');
  return target;
}

const seeded = (writes: readonly { path: string }[]): boolean =>
  writes.some((request) => request.path === '/repos/acme/alpha/contents/NOTICE');

test('a blocked rename blocks a file aimed at the branch it would have brought', async () => {
  const run = await seeding('main').run(['apply', '--yes']);

  assert.equal(run.status, 4, run.stdout + run.stderr);
  assert.equal(seeded(run.writes), false);
  const planned = await seeding('main').run(['plan']);
  assert.match(planned.stdout, /files\.NOTICE/);
  assert.match(planned.stdout, /it writes to the default branch, which was not renamed/);
});

test('a file aimed at a branch known to exist stays planned with the rename blocked', async () => {
  const run = await seeding('main', ['main']).run(['apply', '--yes']);

  assert.equal(seeded(run.writes), true, run.stdout + run.stderr);
});

test('a file waiting for a blocked branch is blocked', async () => {
  const run = await seeding('develop').run(['apply', '--yes']);

  assert.equal(run.status, 4, run.stdout + run.stderr);
  assert.equal(seeded(run.writes), false);
  const planned = await seeding('develop').run(['plan']);
  assert.match(planned.stdout, /it writes to a branch that was not created/);
});
