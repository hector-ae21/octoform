/** A run that is cut short, and what the next one finds. */

import assert from 'node:assert/strict';
import { chmodSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

function organization(): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: Object.fromEntries(
      ['alpha', 'beta', 'gamma'].map((name) => [
        name,
        { settings: { has_wiki: true }, properties: {}, rulesets: [] },
      ]),
    ),
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const world = (policy = 'features: { wiki: false }'): Fixture =>
  fixture(`version: 1\nowners:\n  acme:\n    defaults: { ${policy} }\n`, { acme: organization() });

const serial = ['--concurrency', '1', '--format', 'json'];

interface Printed {
  error?: { code: string };
  owners: Array<{
    exitCode: number;
    error?: { code: string; message: string };
    result: {
      changes: Array<{ id: string }>;
      errors: Array<{ repo: string; message: string }>;
      outcomes: Array<{ id: string; outcome: string; error?: string }>;
    };
  }>;
}

const ownersOf = (run: CliRun): Printed['owners'] => (JSON.parse(run.stdout) as Printed).owners;
const resultOf = (run: CliRun): Printed['owners'][number]['result'] => ownersOf(run)[0]!.result;

const wikis = (target: Fixture): unknown[] =>
  Object.values(target.state().owners.acme!.repos).map((repo) => repo.settings.has_wiki);

/** How many requests a run of these arguments sends up to its first write. */
async function upToFirstWrite(args: string[], prepare?: string[]): Promise<number> {
  const target = world();
  if (prepare) await target.run(prepare);
  const run = await target.run(args);
  const first = run.requests.findIndex((request) => request.method === 'PATCH');
  assert.ok(first >= 0, run.stderr);
  return first + 1;
}

/** Refuse the token of the run once it has had so many requests answered. */
function revokeAfter(target: Fixture, requests: number): void {
  target.edit((state) => {
    state.revoked = { token: 'fake-token', after: state.requests.length + requests };
  });
}

const fresh = { env: { GITHUB_TOKEN: 'fresh-token' } };

function assertCutShort(run: CliRun, target: Fixture): void {
  assert.equal(run.status, 5, run.stdout + run.stderr);
  assert.deepEqual(
    resultOf(run).outcomes.map(({ id, outcome }) => [id, outcome]),
    [
      ['acme/alpha#features.wiki', 'applied'],
      ['acme/beta#features.wiki', 'failed'],
      ['acme/gamma#features.wiki', 'failed'],
    ],
  );
  assert.deepEqual(wikis(target), [false, true, true]);
  assert.deepEqual(
    run.writes.map(({ path }) => path),
    ['/repos/acme/alpha', '/repos/acme/beta'],
  );
  assert.equal(run.requests.at(-1)?.path, '/repos/acme/beta', 'nothing is sent after the 401');
  const [owner] = ownersOf(run);
  assert.equal(owner?.error?.code, 'auth.rejected');
  assert.match(owner!.error!.message, /GitHub stopped accepting the token during the run/u);
  assert.match(owner!.result.outcomes[2]!.error!, /Not attempted: GitHub stopped accepting/u);
}

describe('a token that stops being accepted', { concurrency: true }, () => {
  const apply = ['apply', '--yes', ...serial];

  test('apply reports what was done, and a good token finishes it', async () => {
    const after = await upToFirstWrite(apply);
    const target = world();
    revokeAfter(target, after);

    assertCutShort(await target.run(apply), target);

    const again = await target.run(apply, undefined, fresh);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.deepEqual(
      again.writes.map(({ path }) => path),
      ['/repos/acme/beta', '/repos/acme/gamma'],
    );
    assert.deepEqual(wikis(target), [false, false, false]);
  });

  test('apply --plan is then refused as stale, and a new plan finishes it', async () => {
    const save = ['plan', '--out', 'plan.json', ...serial];
    const apply = ['apply', '--plan', 'plan.json', '--yes', ...serial];
    const after = await upToFirstWrite(apply, save);
    const target = world();
    await target.run(save);
    revokeAfter(target, after);

    assertCutShort(await target.run(apply), target);

    const again = await target.run(apply, undefined, fresh);
    assert.equal(again.status, 2, again.stdout + again.stderr);
    const printed = JSON.parse(again.stdout) as Printed;
    assert.equal((printed.error ?? printed.owners[0]?.error)?.code, 'plan.stale', again.stdout);
    assert.deepEqual(again.writes, []);

    assert.equal((await target.run(save, undefined, fresh)).status, 1);
    const finished = await target.run(apply, undefined, fresh);
    assert.equal(finished.status, 0, finished.stdout + finished.stderr);
    assert.deepEqual(wikis(target), [false, false, false]);
  });

  test('before anything is read ends with status 3', async () => {
    const target = world();
    revokeAfter(target, 0);

    const run = await target.run(apply);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.deepEqual(run.writes, []);
  });

  test('plan reports the repositories it did not read', async () => {
    const plan = ['plan', ...serial];
    const total = (await world().run(plan)).requests.length;
    const target = world();
    revokeAfter(target, total - 2);

    const run = await target.run(plan);

    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.equal(run.requests.length, total - 1, 'nothing is sent after the 401');
    assert.equal(ownersOf(run)[0]?.error?.code, 'auth.rejected');
    assert.ok(resultOf(run).errors.some(({ message }) => message.includes('Not attempted')));
  });

  test('leaves the owners still to run alone', async () => {
    const both = (): Fixture =>
      fixture(
        'version: 1\ndefaults: { features: { wiki: false } }\nowners:\n  acme:\n  globex:\n',
        { acme: organization(), globex: { ...organization(), id: 12 } },
      );
    const whole = await both().run(apply);
    const after = whole.requests.findIndex(({ method }) => method === 'PATCH') + 1;
    const target = both();
    revokeAfter(target, after);

    const run = await target.run(apply);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.equal(run.requests.length, after + 1, 'nothing is sent after the 401');
    assert.deepEqual(
      ownersOf(run).map(({ error }) => error?.code),
      ['auth.rejected', 'auth.rejected'],
    );
  });

  const unwritten = async (config: () => Fixture, args: string[]): Promise<void> => {
    const whole = await config().run(args);
    const before = whole.requests.findIndex(({ method }) => method !== 'GET');
    assert.ok(before > 1, whole.stdout + whole.stderr);
    const target = config();
    revokeAfter(target, before - 1);

    const run = await target.run(args);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.equal(run.requests.length, before, 'nothing is sent after the 401');
    assert.deepEqual(run.writes, []);
    assert.match(run.stdout + run.stderr, /GitHub stopped accepting the token/u);
  };

  const classifying = (): Fixture =>
    fixture(
      'version: 1\nowners:\n  acme:\n    classify: { property: kind, rules: [{ type: lib, when: { file_exists: a.txt } }, { type: lib, when: { visibility: public } }] }\n    types: { lib: {} }\n    repos: { alpha: { type: lib } }\n',
      { acme: organization() },
    );

  for (const [name, args] of [
    ['classify --apply', ['classify', '--apply', '--yes']],
    ['properties sync', ['properties', 'sync', '--yes']],
  ] as const) {
    test(`${name} writes nothing when it happens while reading`, async () => {
      await unwritten(classifying, [...args, '--format', 'json']);
    });

    test(`${name} stops at the write it happens on`, async () => {
      const full = [...args, '--format', 'json'];
      const whole = await classifying().run(full);
      const before = whole.requests.findIndex(({ method }) => method !== 'GET');
      const target = classifying();
      revokeAfter(target, before);

      const run = await target.run(full);

      assert.equal(run.status, 5, run.stdout + run.stderr);
      assert.equal(run.requests.length, before + 1, 'nothing is sent after the 401');
      assert.equal(ownersOf(run)[0]?.error?.code, 'auth.rejected');
    });
  }
});

test('a create whose answer is lost is not sent twice, and planning again converges', async () => {
  const target = world('labels: [{ name: kept, color: cccccc }]');
  target.edit((state) => {
    state.lostAnswers = ['POST /repos/acme/alpha/labels'];
  });

  const run = await target.run(['apply', '--yes', ...serial]);

  assert.equal(run.status, 5, run.stdout + run.stderr);
  assert.equal(
    run.writes.filter(({ path }) => path === '/repos/acme/alpha/labels').length,
    1,
    JSON.stringify(run.writes),
  );
  assert.equal(target.state().owners.acme!.repos.alpha!.labels?.length, 1);

  const planned = await target.run(['plan', ...serial]);
  assert.equal(planned.status, 0, planned.stdout + planned.stderr);
  assert.deepEqual(resultOf(planned).changes, []);
});

const edit = ['edit', 'set', 'features.wiki', 'false', '--repo', 'alpha', '--yes'];
const hook = (name: string): NodeJS.ProcessEnv => ({
  NODE_OPTIONS: `--import=${new URL(`./support/${name}.js`, import.meta.url).href}`,
});
const read = (target: Fixture): string => readFileSync(join(target.dir, 'octoform.yml'), 'utf8');

describe('an edit that is cut short', { concurrency: true }, () => {
  const governed = (): Fixture => world('features: { wiki: true }');

  test('by a token refused while it examines writes nothing', async () => {
    const args = [...edit, '--format', 'json'];
    const whole = await governed().run(args);
    const before = whole.requests.findIndex(({ method }) => method !== 'GET');
    const target = governed();
    const text = read(target);
    revokeAfter(target, before - 1);

    const run = await target.run(args);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.equal(run.requests.length, before, 'nothing is sent after the 401');
    assert.deepEqual(run.writes, []);
    assert.equal(read(target), text);
    assert.equal(ownersOf(run)[0]?.error?.code, 'auth.rejected');
  });

  test('by a token refused at its write ends with status 5', async () => {
    const args = [...edit, '--format', 'json'];
    const whole = await governed().run(args);
    const before = whole.requests.findIndex(({ method }) => method !== 'GET');
    const target = governed();
    revokeAfter(target, before);

    const run = await target.run(args);

    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(read(target), /wiki: false/u);
    assert.equal(ownersOf(run)[0]?.error?.code, 'auth.rejected');
  });

  test('between the file and GitHub leaves that one change to plan', async () => {
    const target = governed();

    const run = await target.run(edit, undefined, { env: hook('exit-after-rename') });

    assert.equal(run.status, 137, run.stdout + run.stderr);
    assert.deepEqual(run.writes, []);
    assert.match(read(target), /wiki: false/u);
    const planned = await target.run(['plan', ...serial]);
    assert.equal(planned.status, 1, planned.stdout + planned.stderr);
    assert.deepEqual(
      resultOf(planned).changes.map(({ id }) => id),
      ['acme/alpha#features.wiki'],
    );
  });

  const assertNothingDone = (target: Fixture, before: string, run: CliRun): void => {
    assert.equal(run.status, 5, run.stdout + run.stderr);
    assert.match(run.stderr, /could not be written, so nothing was applied/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(target), before);
    assert.deepEqual(readdirSync(target.dir).sort(), ['github.json', 'octoform.yml']);
  };

  test('by a folder that takes no new file sends nothing', async () => {
    const target = governed();
    const before = read(target);

    const run = await target.run(edit, undefined, { env: hook('refuse-temporary') });

    assertNothingDone(target, before, run);
  });

  test(
    'by a read-only file asks nothing and sends nothing',
    { skip: process.getuid?.() === 0 && 'The superuser can write a read-only file' },
    async () => {
      const target = governed();
      const before = read(target);
      chmodSync(join(target.dir, 'octoform.yml'), 0o444);

      const run = await target.run(edit.filter((argument) => argument !== '--yes'));

      chmodSync(join(target.dir, 'octoform.yml'), 0o666);
      assertNothingDone(target, before, run);
      assert.doesNotMatch(run.stdout, /\[y\/N\]/u);
    },
  );
});
