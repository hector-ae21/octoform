/** `edit set` and `edit unset`, run against real files and a fake GitHub. */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import { Ajv } from 'ajv';
import { ERROR_CODES } from '../src/cli-contract.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

interface Result {
  repository?: string;
  key: string;
  action: string;
  file?: string;
  fileChanged: boolean;
  diff: { removed: string[]; added: string[] };
  outcome: string;
  changes: Array<{ key: string; repo?: string }>;
  outcomes: unknown[];
  pending: number;
}

interface Document {
  command: string;
  exitCode: number;
  error?: { code: string; message: string };
  owners?: Array<{
    owner: string;
    error?: { code: string; message: string };
    warnings?: Array<{ code: string; message: string }>;
    result?: Result;
  }>;
}

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/cli-output.schema.json', 'utf8')) as object,
);

function repository(extra: Partial<FakeRepository> = {}): FakeRepository {
  return {
    settings: { has_wiki: true, has_issues: true, private: true, visibility: 'private' },
    properties: {},
    rulesets: [],
    ...extra,
  };
}

function organization(extra: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: { alpha: repository(), beta: repository() },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...extra,
  };
}

function one(config: string, owner: FakeOwner = organization()): Fixture {
  return fixture(config, { acme: owner });
}

const read = (held: Fixture, file = 'octoform.yml'): string =>
  readFileSync(join(held.dir, file), 'utf8');

function write(held: Fixture, file: string, content: string): void {
  mkdirSync(dirname(join(held.dir, file)), { recursive: true });
  writeFileSync(join(held.dir, file), content, 'utf8');
}

const sent = (run: CliRun): Array<[string, string, unknown]> =>
  run.writes.map(({ method, path, body }) => [method, path, body]);

async function json(held: Fixture, args: string[]): Promise<{ run: CliRun; document: Document }> {
  const run = await held.run([...args, '--format', 'json']);
  const document = JSON.parse(run.stdout) as Document;
  assert.ok(validate(document), JSON.stringify(validate.errors));
  assert.equal(document.exitCode, run.status);
  return { run, document };
}

const result = (document: Document): Result => document.owners?.[0]?.result as Result;

const errorOf = (document: Document): { code: string; message: string } =>
  (document.owners?.[0]?.error ?? document.error) as { code: string; message: string };

const wiki = ['edit', 'set', 'features.wiki', 'false', '--repo', 'alpha'];

describe('edit set', () => {
  test('writes the file, then GitHub, and repeating it changes nothing', async () => {
    const held = one('owner: acme\n# kept\n');
    const run = await held.run([...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(read(held), /repos:\s+alpha:\s+features:\s+wiki: false/u);
    assert.match(read(held), /^# kept$/mu);
    assert.match(run.stdout, /^@@ -\d+,\d+ \+\d+,\d+ @@$/mu);
    assert.match(run.stdout, /^\+ {6}wiki: false$/mu);
    assert.equal(run.writes.length, 1);
    assert.equal(run.writes[0]?.path, '/repos/acme/alpha');
    assert.deepEqual(
      readdirSync(held.dir).filter((name) => name.endsWith('.tmp')),
      [],
    );

    const written = read(held);
    const again = await held.run([...wiki, '--yes']);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /Nothing to change\./u);
    assert.deepEqual(again.writes, []);
    assert.equal(read(held), written);
  });

  test('asks before anything is written, on disk or on GitHub', async () => {
    const config = 'owner: acme\n';
    const held = one(config);
    let atQuestion: string | undefined;
    const run = await held.run(wiki, undefined, {
      answerWhenAsked: {
        question: 'Apply 1 change(s)?',
        get reply() {
          atQuestion = read(held);
          return 'y\n';
        },
      },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(atQuestion, config);
    assert.equal(run.sentBeforeAnswer?.filter((request) => request.method !== 'GET').length, 0);
    assert.match(read(held), /wiki: false/u);
  });

  test('a refused question leaves everything as it was', async () => {
    const held = one('owner: acme\n');
    const run = await held.run(wiki, 'n\n');
    assert.equal(run.status, 1);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n');
  });

  test('a file that changed during the question is not overwritten', async () => {
    const held = one('owner: acme\n');
    const run = await held.run(wiki, undefined, {
      answerWhenAsked: {
        question: 'Apply 1 change(s)?',
        get reply() {
          write(held, 'octoform.yml', 'owner: acme\n# someone else\n');
          return 'y\n';
        },
      },
    });
    assert.equal(run.status, 4, run.stderr);
    assert.match(run.stderr, /changed while the command ran/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n# someone else\n');
  });

  test('a file that cannot be written applies nothing', async () => {
    const held = one('owner: acme\n');
    const hook = new URL('./support/refuse-rename.js', import.meta.url).href;
    const run = await held.run([...wiki, '--yes'], undefined, {
      env: { NODE_OPTIONS: `--import=${hook}` },
    });
    assert.equal(run.status, 5, run.stderr);
    assert.match(run.stderr, /could not be written, so nothing was applied/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n');
    assert.deepEqual(readdirSync(held.dir).sort(), ['github.json', 'octoform.yml']);
  });

  test('keeps the edited file when GitHub refuses, and the change stays planned', async () => {
    const held = one('owner: acme\n');
    held.edit((state) => (state.failures['PATCH /repos/acme/alpha'] = 500));
    const { run, document } = await json(held, [...wiki, '--yes']);
    assert.equal(run.status, 5, run.stderr);
    assert.equal(result(document).outcome, 'failed');
    assert.equal(result(document).fileChanged, true);
    assert.match(errorOf(document).message, /already has the wanted value.*"octoform apply"/u);
    assert.match(read(held), /wiki: false/u);
    held.edit((state) => (state.failures = {}));
    const planned = await held.run(['plan']);
    assert.match(planned.stdout, /wiki/u);
  });

  test('applies a value the file already holds without touching the file', async () => {
    const config = 'owner: acme\nrepos: { alpha: { features: { wiki: false } } }\n';
    const held = one(config);
    const { run, document } = await json(held, [...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.writes.length, 1);
    assert.equal(result(document).fileChanged, false);
    assert.deepEqual(result(document).diff, { removed: [], added: [] });
    assert.equal(read(held), config);
  });

  test('writes a file that GitHub already matches, after its own question', async () => {
    const held = one('owner: acme\n');
    const run = await held.run(['edit', 'set', 'features.wiki', 'true', '--repo', 'alpha'], 'y\n');
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Write the file\? \[y\/N\]/u);
    assert.deepEqual(run.writes, []);
    assert.match(read(held), /wiki: true/u);
  });

  test('takes a list, a map entry and a list entry in brackets', async () => {
    const held = one(
      'owner: acme\nrepos:\n  alpha:\n    labels: [{ name: bug, color: ff0000 }]\n',
      organization({
        repos: { alpha: repository({ labels: [{ name: 'bug', color: 'ff0000' }] }) },
      }),
    );
    for (const args of [
      ['repo.topics', '[a, b]'],
      ['actions.variables.REGION', 'eu'],
      ['labels[bug].color', "'00ff00'"],
    ]) {
      const run = await held.run(['edit', 'set', ...args, '--repo', 'alpha', '--yes']);
      assert.equal(run.status, 0, `${args[0]}: ${run.stderr}`);
      assert.ok(run.writes.length > 0, args[0]);
    }
    assert.match(read(held), /topics:/u);
    assert.match(read(held), /REGION: eu/u);
    assert.match(read(held), /00ff00/u);
  });

  test('accepts a null for a field of a list entry, which leaves it unmanaged', async () => {
    const held = one('owner: acme\nrepos:\n  alpha:\n    labels: [{ name: bug, color: ff0000 }]\n');
    const run = await held.run([
      'edit',
      'set',
      'labels[bug]',
      '{ color: null, description: broken }',
      '--repo',
      'alpha',
      '--yes',
    ]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(read(held), /description: broken/u);
  });

  test('takes the value of --from, from a file', async () => {
    const held = one('owner: acme\n');
    write(held, 'topics.json', '["x", "y"]');
    const run = await held.run([
      'edit',
      'set',
      'repo.topics',
      '--from',
      'topics.json',
      '--repo',
      'alpha',
      '--yes',
    ]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(read(held), /topics:/u);

    write(held, 'topics.txt', '["x"]');
    const refused = await held.run([
      'edit',
      'set',
      'repo.topics',
      '--from',
      'topics.txt',
      '--repo',
      'alpha',
    ]);
    assert.equal(refused.status, 2);
    assert.deepEqual(refused.requests, []);
  });

  test('edits the imported file that declares the value', async () => {
    const held = one('owner: acme\nimports: [wiki.yml]\n');
    write(held, 'wiki.yml', 'repos:\n  alpha:\n    features:\n      wiki: true\n');
    const { run, document } = await json(held, [...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(result(document).file, join(held.dir, 'wiki.yml'));
    assert.match(read(held, 'wiki.yml'), /wiki: false/u);
    assert.equal(read(held), 'owner: acme\nimports: [wiki.yml]\n');
  });

  test('edits a .json import', async () => {
    const held = one('owner: acme\nimports: [wiki.json]\n');
    write(held, 'wiki.json', '{ "repos": { "alpha": { "features": { "wiki": true } } } }\n');
    const run = await held.run([...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(
      read(held, 'wiki.json'),
      '{ "repos": { "alpha": { "features": { "wiki": false } } } }\n',
    );
  });

  test('refuses to write through an import that links outside the folder', async (t: TestContext) => {
    const held = one('owner: acme\nimports: [linked.yml]\n');
    const outside = one('owner: acme\n');
    write(outside, 'wiki.yml', 'repos: { alpha: { features: { wiki: true } } }\n');
    try {
      symlinkSync(join(outside.dir, 'wiki.yml'), join(held.dir, 'linked.yml'), 'file');
    } catch {
      t.skip('this system does not let the test create links');
      return;
    }
    const run = await held.run([...wiki, '--yes']);
    assert.equal(run.status, 4, run.stderr);
    const target = realpathSync.native(join(outside.dir, 'wiki.yml'));
    assert.ok(
      run.stderr.includes(
        `linked.yml leads to ${target}, which is outside the folder of the configuration ` +
          'and can be shared',
      ),
      run.stderr,
    );
    assert.deepEqual(run.writes, []);
    assert.match(read(outside, 'wiki.yml'), /wiki: true/u);
  });

  test('refuses to write through a link inside the folder', async (t: TestContext) => {
    const config = 'owner: acme\nimports: [linked.yml]\n';
    const content = 'repos: { alpha: { features: { wiki: true } } }\n';
    const held = one(config);
    write(held, 'wiki.yml', content);
    try {
      symlinkSync(join(held.dir, 'wiki.yml'), join(held.dir, 'linked.yml'), 'file');
    } catch {
      t.skip('this system does not let the test create links');
      return;
    }
    const run = await held.run([...wiki, '--yes']);
    assert.equal(run.status, 4, run.stderr);
    assert.match(run.stderr, /linked\.yml cannot be written: it is a symbolic link\./u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held, 'wiki.yml'), content);
    assert.equal(read(held), config);
  });

  test('needs --owner when the file declares several accounts', async () => {
    const config = 'version: 1\nowners:\n  acme:\n  globex:\n';
    const held = fixture(config, { acme: organization(), globex: organization({ id: 12 }) });
    const refused = await held.run([...wiki, '--yes']);
    assert.equal(refused.status, 2);
    assert.deepEqual(refused.requests, []);
    const run = await held.run([...wiki, '--owner', 'globex', '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.writes[0]?.path, '/repos/globex/alpha');
    const qualified = await held.run([
      'edit',
      'set',
      'features.wiki',
      'false',
      '--repo',
      'acme/alpha',
      '--yes',
    ]);
    assert.equal(qualified.status, 0, qualified.stderr);
    assert.equal(qualified.writes[0]?.path, '/repos/acme/alpha');
  });

  test('refuses to start a list that would hide an inherited one', async () => {
    const config = 'owner: acme\ndefaults:\n  labels: [{ name: bug, color: ff0000 }]\n';
    const held = one(config);
    const { run, document } = await json(held, [
      'edit',
      'set',
      'labels[feature].color',
      "'00ff00'",
      '--repo',
      'alpha',
      '--yes',
    ]);
    assert.equal(run.status, 4, run.stderr);
    assert.equal(errorOf(document).code, 'config.edit-ineffective');
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), config);
  });

  test('refuses a value shaped like a credential without repeating it', async () => {
    const token = `ghp_${'a1B2'.repeat(9)}`;
    const held = one('owner: acme\n');
    for (const args of [
      ['edit', 'set', 'actions.variables.TOKEN', token, '--repo', 'alpha'],
      ['edit', 'set', `actions.variables.${token}`, 'x', '--repo', 'alpha'],
      ['edit', 'set', 'actions.variables.TOKEN', 'x', token],
    ]) {
      const run = await held.run(args);
      assert.equal(run.status, 2, run.stderr);
      assert.ok(!`${run.stdout}${run.stderr}`.includes(token));
      assert.deepEqual(run.requests, []);
    }
    assert.equal(read(held), 'owner: acme\n');
  });

  test('refuses what the loader refuses, with its message', async () => {
    const held = one('owner: acme\n');
    const run = await held.run(['edit', 'set', 'repo.visibility', 'secret', '--repo', 'alpha']);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /visibility/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n');
  });

  test('refuses a value of the wrong type before anything is asked of GitHub', async () => {
    const held = one('owner: acme\n');
    for (const value of ['maybe', 'no']) {
      const run = await held.run([
        'edit',
        'set',
        'features.wiki',
        value,
        '--repo',
        'alpha',
        '--yes',
      ]);
      assert.equal(run.status, 2, run.stderr);
      assert.match(run.stderr, /must be true or false/u);
      assert.deepEqual(run.writes, []);
    }
    assert.equal(read(held), 'owner: acme\n');
  });

  test('needs a key and a value', async () => {
    const held = one('owner: acme\n');
    for (const [args, said] of [
      [['edit', 'set'], /needs a key/u],
      [['edit', 'set', 'features.wiki'], /needs a value or --from/u],
      [['edit', 'set', 'features.wiki', 'null'], /edit unset/u],
      [['edit', 'set', 'features.wiki', ' '], /edit unset/u],
      [['edit', 'set', 'features.wiki', 'true', '--from', 'a.yml'], /not both/u],
      [['edit'], /edit set \| edit unset/u],
    ] as const) {
      const run = await held.run([...args]);
      assert.equal(run.status, 2, args.join(' '));
      assert.match(run.stderr, said, args.join(' '));
      assert.deepEqual(run.requests, []);
    }
  });

  test('takes a negative number as the value', async () => {
    const held = one('owner: acme\n');
    const run = await held.run([
      'edit',
      'set',
      'actions.variables.OFFSET',
      '-1',
      '--repo',
      'alpha',
    ]);
    assert.doesNotMatch(run.stderr, /Unknown|needs a value/u);
  });

  test('needs both flags to remove something unattended', async () => {
    const config = 'owner: acme\nrepos:\n  alpha: {}\n';
    const owner = organization({
      repos: { alpha: repository({ labels: [{ name: 'old', color: 'cccccc' }] }) },
    });
    const held = one(config, owner);
    const args = ['edit', 'set', 'labels', '[{ name: old, mode: absent }]', '--repo', 'alpha'];
    const refused = await held.run([...args, '--yes']);
    assert.equal(refused.status, 4, refused.stderr);
    assert.deepEqual(refused.writes, []);
    assert.equal(read(held), config);
    const declined = await held.run(args, 'y\n');
    assert.equal(declined.status, 1);
    assert.equal(read(held), config);
    const run = await held.run([...args, '--yes', '--allow-destructive']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.writes[0]?.method, 'DELETE');
  });

  test('writes nothing when a change of the edit is blocked', async () => {
    const config = 'owner: acme\n';
    const held = one(
      config,
      organization({ repos: { alpha: repository({ collaborators: { admin: 'admin' } }) } }),
    );
    const { run, document } = await json(held, [
      'edit',
      'set',
      'access.users.admin',
      'write',
      '--repo',
      'alpha',
      '--yes',
    ]);
    assert.equal(run.status, 4, run.stderr);
    assert.equal(errorOf(document).code, 'run.blocked');
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), config);
  });

  test('refuses a change that waits for a pending one, and says to apply first', async () => {
    const config =
      'owner: acme\ndefaults:\n  rulesets:\n' +
      '    - { name: main, enforcement: active, block_deletion: true, target_branches: ["~DEFAULT_BRANCH"] }\n';
    const held = one(config);
    const { run, document } = await json(held, [
      'edit',
      'set',
      'repo.visibility',
      'public',
      '--repo',
      'alpha',
      '--yes',
    ]);
    assert.equal(run.status, 4, run.stderr);
    assert.match(errorOf(document).message, /repo\.visibility.*rulesets\.main.*"octoform apply"/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), config);
  });

  test('counts pending changes and does not send them', async () => {
    const config =
      'owner: acme\ndefaults:\n  features: { issues: false }\n  rulesets:\n' +
      '    - { name: main, enforcement: active, block_deletion: true, target_branches: ["~DEFAULT_BRANCH"] }\n';
    const held = one(config);
    const { run, document } = await json(held, [...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(result(document).pending, 2);
    assert.deepEqual(
      result(document).changes.map((change) => change.key),
      ['features.wiki'],
    );
    assert.deepEqual(sent(run), [['PATCH', '/repos/acme/alpha', { has_wiki: false }]]);
    const text = await held.run(['edit', 'set', 'features.wiki', 'false', '--repo', 'alpha']);
    assert.match(text.stdout, /2 other change\(s\) are pending\. Run "octoform plan"/u);
  });

  test('sends what editing by hand and applying would send', async () => {
    const before = 'owner: acme\nrepos:\n  alpha:\n    repo: { description: old }\n';
    const owner = (): FakeOwner =>
      organization({
        repos: { alpha: repository({ settings: { description: 'old', has_wiki: true } }) },
      });
    const edited = one(before, owner());
    const run = await edited.run([...wiki, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    const byHand = one(read(edited), owner());
    const applied = await byHand.run(['apply', '--repo', 'alpha', '--yes']);
    assert.equal(applied.status, 0, applied.stderr);
    assert.deepEqual(sent(run), sent(applied));
    const reads = run.requests
      .filter(
        (request) =>
          request.method === 'GET' && !['/user', '/repos/acme/alpha'].includes(request.path),
      )
      .map((request) => `${request.path}${request.query ?? ''}`);
    assert.deepEqual(reads, [...new Set(reads)]);
  });

  test('changes the organization without --repo', async () => {
    const held = one('owner: acme\n', organization({ settings: { description: 'old' } }));
    const run = await held.run(['edit', 'set', 'profile.description', 'new', '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(read(held), /organization:\s+profile:\s+description: new/u);
    assert.deepEqual(sent(run), [['PATCH', '/orgs/acme', { description: 'new' }]]);
  });

  test('applies without writing under --no-yaml-sync, and warns', async () => {
    const config = 'owner: acme\n';
    const held = one(config);
    const { run, document } = await json(held, [...wiki, '--yes', '--no-yaml-sync']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.writes.length, 1);
    assert.equal(read(held), config);
    assert.equal(result(document).fileChanged, false);
    assert.deepEqual(result(document).diff, { removed: [], added: [] });
    assert.equal(document.owners?.[0]?.warnings?.[0]?.code, 'config.not-synchronized');
  });

  test('shows the comments of a replaced list as removed', async () => {
    const config = 'owner: acme\nrepos:\n  alpha:\n    repo:\n      topics:\n        - a # why a\n';
    const held = one(config);
    const run = await held.run(['edit', 'set', 'repo.topics', '[b]', '--repo', 'alpha', '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^- {8}- a # why a$/mu);
  });

  test('says how many comments a change removes, before asking and with --yes', async () => {
    const config =
      'owner: acme\nrepos:\n  alpha:\n    repo:\n      topics:\n        - a # why a\n        - b # why b\n        - c # why c\n';
    const args = ['edit', 'set', 'repo.topics', '[b]', '--repo', 'alpha'];
    const note = /^Note: this change removes 2 comment\(s\) under "repo\.topics"\.$/mu;

    const asked = await one(config).run(args, 'n\n');
    assert.match(asked.stdout, note);

    const held = one(config);
    const run = await held.run([...args, '--yes']);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, note);
    assert.match(read(held), /- b # why b$/mu);
  });

  test('says nothing about comments when the change removes none', async () => {
    const run = await one('owner: acme\n# kept\n').run([...wiki, '--yes']);
    assert.doesNotMatch(run.stdout, /comment\(s\)/u);
  });
});

describe('edit unset', () => {
  const unset = (key: string): string[] => ['edit', 'unset', key, '--repo', 'alpha', '--yes'];

  test('stops managing a key, and says GitHub keeps what it has', async () => {
    const held = one('owner: acme\nrepos:\n  alpha:\n    features:\n      wiki: false\n');
    const run = await held.run(unset('features.wiki'));
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /GitHub keeps what it has, and Octoform no longer manages it\./u);
    assert.deepEqual(run.writes, []);
    assert.doesNotMatch(read(held), /wiki/u);
  });

  test('applies what a wider layer then says', async () => {
    const held = one(
      'owner: acme\ndefaults: { features: { wiki: false } }\n' +
        'repos:\n  alpha:\n    features:\n      wiki: true\n',
    );
    const run = await held.run(unset('features.wiki'));
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(sent(run), [['PATCH', '/repos/acme/alpha', { has_wiki: false }]]);
  });

  test('removes a list, a map entry and a list entry in brackets', async () => {
    const held = one(
      'owner: acme\nrepos:\n  alpha:\n    repo:\n      topics: [a]\n' +
        '    actions:\n      variables: { A: one, B: two }\n' +
        '    labels:\n      - { name: bug, color: ff0000 }\n      - { name: feature, color: ff0000 }\n',
    );
    for (const key of ['repo.topics', 'actions.variables.A', 'labels[bug]']) {
      const run = await held.run(unset(key));
      assert.equal(run.status, 0, `${key}: ${run.stderr}`);
    }
    assert.doesNotMatch(read(held), /topics|A: one|name: bug/u);
    assert.match(read(held), /B: two/u);
  });

  test('refuses to remove what names a list entry', async () => {
    const config = 'owner: acme\nrepos:\n  alpha:\n    labels:\n      - name: bug\n';
    const held = one(config);
    const run = await held.run(unset('labels[bug].name'));
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, /needs a "name" written as text/u);
    assert.equal(read(held), config);
  });

  test('takes neither a value nor --no-yaml-sync', async () => {
    const held = one('owner: acme\n');
    for (const extra of [['true'], ['--no-yaml-sync'], ['--from', 'a.yml']]) {
      const run = await held.run(['edit', 'unset', 'features.wiki', ...extra]);
      assert.equal(run.status, 2, extra.join(' '));
      assert.deepEqual(run.requests, []);
    }
  });
});

describe('the version', () => {
  test('is printed by --version and -v', async () => {
    const held = one('owner: acme\n');
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    for (const flag of ['--version', '-v']) {
      const run = await held.run([flag]);
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout.trim(), version);
      assert.deepEqual(run.requests, []);
    }
  });
});

/** A short digest of what each code meant before the commands that edit. */
const EARLIER_CODES: Record<string, string> = {
  'usage.unknown-command': '7aeee4b01ad9',
  'usage.unknown-option': 'e151b5f701fc',
  'usage.unused-option': '0de990b6e591',
  'usage.invalid-value': 'f5c563a302dd',
  'usage.missing-value': '15131b377ed1',
  'config.not-found': '999386c30b23',
  'config.invalid': '578c9f35b3d5',
  'config.unknown-key': '565de4abccc0',
  'config.not-applicable': '159e44837e78',
  'config.legacy-owner': 'bf9eb10dcaf5',
  'config.unknown-selection': 'e852943c4ba2',
  'auth.missing': '4f16aac92175',
  'auth.rejected': '4b3237a64d8f',
  'auth.scope': 'b1fd1daa39aa',
  'auth.no-user': 'e52a680a7cc7',
  'github.error': 'd33d7ca60685',
  'github.rate-limit': 'bc7f1a609098',
  'github.unavailable': 'dce6022460fb',
  'github.not-found': '8753a54a0e30',
  'plan.unsupported-schema-version': 'd0f11a6dd2d6',
  'plan.octoform-version-mismatch': '1c32d300d00a',
  'plan.expired': '2889789da44f',
  'plan.actor-mismatch': '34f4f64bf379',
  'plan.owner-identity-mismatch': '8f9ae54b2a1d',
  'plan.config-digest-mismatch': '7fbeeb03d31e',
  'plan.source-digest-mismatch': 'c1516eb819ca',
  'plan.unreadable': '5c7d0b2b9e79',
  'plan.stale': '99982edb8eb8',
  'plan.incomplete': '87c42271ad3c',
  'plan.not-saved': 'ee664f17675a',
  'plan.unwritable': 'bf6043ed9c92',
  'run.not-attempted': '4029a7613e2a',
  'run.declined': '7c6f853df765',
  'run.needs-permission': '1a832eb36d88',
  'run.refused': 'bf397720bdf9',
  'run.state-conflict': '686b76ee560d',
  'run.unexpected': 'aa3175d36342',
  'run.unsupported-node': 'f79f9e79ca03',
  'run.stale-build': '9adbde5bed8e',
  'run.repository-excluded': '3511a4c1d74a',
  'run.repository-archived': 'e3f175f0990f',
  'run.organization-left-out': 'ae4f8bf5dd2f',
  'run.no-property-values': 'e49ef5391ecc',
  'audit.no-type': '6dbd7c4bd8c6',
  'audit.no-description': '61795e2624f1',
  'audit.no-topics': 'a13a5d8a4d82',
  'audit.too-many-topics': 'acfd3d460e21',
};

test('the codes published before keep their meaning', () => {
  for (const [code, digest] of Object.entries(EARLIER_CODES)) {
    const meaning = (ERROR_CODES as Record<string, string>)[code] ?? '';
    assert.equal(createHash('sha256').update(meaning).digest('hex').slice(0, 12), digest, code);
  }
  assert.ok(Object.keys(EARLIER_CODES).length > 0);
});

describe('a value typed for edit set', () => {
  const typed = (value: string): string[] => [
    'edit',
    'set',
    'repo.description',
    value,
    '--repo',
    'alpha',
    '--yes',
  ];

  for (const value of [
    'C # compiler',
    '&co tools',
    '!important text',
    '[&a x, *a]',
    '{ a: &b 1 }',
    '[x] # y',
  ]) {
    test(`refuses ${value}, which YAML would not keep as written`, async () => {
      const held = one('owner: acme\n');
      const { run, document } = await json(held, typed(value));
      assert.equal(run.status, 2, run.stdout + run.stderr);
      assert.equal(errorOf(document).code, 'usage.invalid-value');
      assert.match(errorOf(document).message, /Quote a text/u);
      assert.deepEqual(run.writes, []);
      assert.equal(read(held), 'owner: acme\n');
    });
  }

  test('keeps a quoted text as written', async () => {
    const held = one('owner: acme\n');
    const run = await held.run(typed("'C # compiler'"));
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.deepEqual(run.writes[0]?.body, { description: 'C # compiler' });
  });
});
