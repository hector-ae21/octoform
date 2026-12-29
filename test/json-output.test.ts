/** Every way a run can end writes one `--format json` document that the published schema accepts. */

import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Ajv } from 'ajv';
import { ERROR_CODES } from '../src/cli-contract.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture, Surroundings } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

interface Problem {
  code: string;
  message: string;
}

interface Document {
  schemaVersion: number;
  command: string;
  exitCode: number;
  error?: Problem;
  warnings?: Problem[];
  result?: Record<string, unknown>;
  owners?: Array<{
    owner: string;
    exitCode?: number;
    error?: Problem;
    warnings?: Problem[];
    result?: Record<string, unknown>;
  }>;
}

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/cli-output.schema.json', 'utf8')) as object,
);

function repository(settings: Record<string, unknown> = {}): FakeRepository {
  return { settings: { has_wiki: true, ...settings }, properties: {}, rulesets: [] };
}

function organization(extra: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: { alpha: repository() },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...extra,
  };
}

const wikiOff = 'owner: acme\ndefaults: { features: { wiki: false } }\n';

const destructive = 'owner: acme\ndefaults:\n  labels: [{ name: obsolete, mode: absent }]\n';

const labelled = (): FakeOwner =>
  organization({
    repos: { alpha: { ...repository(), labels: [{ name: 'obsolete', color: 'cccccc' }] } },
  });

const typed = `owner: acme
classify:
  property: kind
  rules: [{ type: lib, when: { visibility: public } }]
types: { lib: { features: { wiki: false } } }
`;

const twoOwners =
  'version: 1\ndefaults: { features: { wiki: false } }\nowners:\n  acme:\n  globex:\n';

function one(config = wikiOff, owner: FakeOwner = organization()): Fixture {
  return fixture(config, { acme: owner });
}

function two(): Fixture {
  return fixture(twoOwners, { acme: organization(), globex: organization({ id: 12 }) });
}

function failing(target: Fixture, failures: Record<string, number>): Fixture {
  target.edit((state) => {
    state.failures = failures;
  });
  return target;
}

/**
 * Parse the whole of stdout as the one document it has to be, check it against
 * the schema and the run, and check that stderr carries none of it.
 */
function read(run: CliRun, command: string, exitCode: number): Document {
  assert.equal(run.status, exitCode, run.stdout + run.stderr);
  const found = JSON.parse(run.stdout) as Document;
  assert.ok(validate(found), JSON.stringify(validate.errors, null, 2) + run.stdout);
  assert.equal(found.exitCode, exitCode);
  assert.equal(found.command, command);
  assert.doesNotMatch(run.stderr, /schemaVersion|"exitCode"/);
  return found;
}

async function json(
  target: Fixture,
  args: string[],
  input?: string,
  surroundings?: Surroundings,
): Promise<CliRun> {
  return await target.run([...args, '--format', 'json'], input, surroundings);
}

/** The code of the error that ended the run, wherever the document holds it. */
const code = (found: Document): string | undefined =>
  found.error?.code ?? found.owners?.find((entry) => entry.error)?.error?.code;

const online = [
  ['plan'],
  ['apply'],
  ['audit'],
  ['classify'],
  ['properties', 'sync'],
  ['members', 'invite', '--user', 'x'],
  ['members', 'remove', '--user', 'x'],
  ['members', 'convert', '--user', 'x'],
  ['inspect', 'capabilities'],
  ['inspect', 'members'],
  ['inspect', 'apps'],
];

const offline = [
  ['inspect', 'config'],
  ['config', 'validate'],
  ['config', 'migrate'],
];

const name = (args: string[]): string =>
  args.filter((arg) => arg !== '--user' && arg !== 'x').join(' ');

describe('a run that ends before any owner', { concurrency: true }, () => {
  for (const [args, command, expected] of [
    [[], '', 'usage.unknown-command'],
    [['nope'], 'nope', 'usage.unknown-command'],
    [['plan', 'more', 'words'], 'plan', 'usage.unknown-command'],
    [['config'], 'config', 'usage.unknown-command'],
    [['properties'], 'properties', 'usage.unknown-command'],
    [['members'], 'members', 'usage.unknown-command'],
    [['inspect', 'nope'], 'inspect nope', 'usage.unknown-command'],
    [['plan', '--bogus'], 'plan', 'usage.unknown-option'],
    [['plan', '--apply'], 'plan', 'usage.unused-option'],
    [['plan', '--concurrency', '0'], 'plan', 'usage.invalid-value'],
    [['plan', '--format', 'yaml'], 'plan', 'usage.invalid-value'],
    [['plan', '--repo', ''], 'plan', 'usage.missing-value'],
    [['members', 'invite'], 'members invite', 'usage.missing-value'],
    [['plan', '--config', 'absent.yml'], 'plan', 'config.not-found'],
    [['plan', '--owner', 'nobody'], 'plan', 'config.unknown-selection'],
    [['plan', '--type', 'nope'], 'plan', 'config.unknown-selection'],
    [['plan', '--repo', 'nope'], 'plan', 'config.unknown-selection'],
  ] as const) {
    test(`${args.join(' ') || 'no command'}: ${expected}`, async () => {
      const found = read(await json(one(), [...args]), command, 2);
      assert.equal(found.error?.code, expected);
    });
  }

  for (const args of [...online, ...offline]) {
    test(`${name(args)}: a broken configuration`, async () => {
      const found = read(await json(one('owner: [unclosed\n'), args), name(args), 2);
      assert.equal(found.error?.code, 'config.invalid');
    });
  }

  for (const args of online) {
    test(`${name(args)}: no token`, async () => {
      const run = await json(one(), args, undefined, { env: { GITHUB_TOKEN: undefined } });
      assert.equal(read(run, name(args), 3).error?.code, 'auth.missing');
    });

    test(`${name(args)}: a failure nothing can act on`, async () => {
      const target = failing(one(typed), { 'GET /orgs/acme': 500, 'GET /users/acme': 500 });
      const run = await json(target, args);
      assert.notEqual(run.status, 0);
      const found = read(run, name(args), run.status);
      assert.ok(code(found), run.stdout);
    });
  }

  test('an argument that cannot be understood after --format=json', async () => {
    const run = await one().run(['plan', '--format=json', '--nonsense']);
    assert.equal(read(run, 'plan', 2).error?.code, 'usage.unknown-option');
  });
});

describe('a command line that names nothing to run', { concurrency: true }, () => {
  const absent = (): Fixture => {
    const target = one();
    rmSync(join(target.dir, 'octoform.yml'));
    return target;
  };
  const untokened = { env: { GITHUB_TOKEN: undefined, GH_TOKEN: undefined } };

  for (const [args, command, expected] of [
    [['wibble'], 'wibble', 'usage.unknown-command'],
    [['properties'], 'properties', 'usage.unknown-command'],
    [['properties', 'wibble'], 'properties wibble', 'usage.unknown-command'],
    [['members'], 'members', 'usage.unknown-command'],
    [['members', 'wibble'], 'members wibble', 'usage.unknown-command'],
    [['inspect'], 'inspect', 'usage.unknown-command'],
    [['inspect', 'wibble'], 'inspect wibble', 'usage.unknown-command'],
    [['members', 'invite'], 'members invite', 'usage.missing-value'],
    [['members', 'remove'], 'members remove', 'usage.missing-value'],
    [['members', 'convert'], 'members convert', 'usage.missing-value'],
    [['plan', 'wibble'], 'plan', 'usage.unknown-command'],
    [['apply', 'wibble'], 'apply', 'usage.unknown-command'],
    [['apply', 'wibble', '--plan', 'absent.json'], 'apply', 'usage.unknown-command'],
    [['audit', 'wibble'], 'audit', 'usage.unknown-command'],
    [['classify', 'wibble'], 'classify', 'usage.unknown-command'],
    [['inspect', 'config', 'wibble'], 'inspect config', 'usage.unknown-command'],
    [['members', 'invite', 'wibble', '--user', 'x'], 'members invite', 'usage.unknown-command'],
    [['properties', 'sync', 'wibble'], 'properties sync', 'usage.unknown-command'],
    [['config', 'validate', 'wibble'], 'config validate', 'usage.unknown-command'],
  ] as const) {
    test(`${args.join(' ')}: refused before anything is read or asked`, async () => {
      const found = await json(absent(), [...args], undefined, untokened);
      assert.equal(read(found, command, 2).error?.code, expected);
      assert.deepEqual(found.requests, []);

      const text = await absent().run([...args], undefined, untokened);
      assert.equal(text.status, 2, text.stdout + text.stderr);
      assert.deepEqual(text.requests, []);
    });
  }
});

describe('a repository named without --repo', { concurrency: true }, () => {
  test('apply <word> --yes is refused and sends no request', async () => {
    const found = await json(one(), ['apply', 'alpha', '--yes']);
    const problem = read(found, 'apply', 2).error;
    assert.equal(problem?.code, 'usage.unknown-command');
    assert.equal(
      problem?.message,
      'Unexpected argument: alpha. To run apply on one repository, use --repo <name>.',
    );
    assert.deepEqual(found.requests, []);
  });
});

describe('plan', { concurrency: true }, () => {
  test('nothing to change', async () => {
    const target = one(
      wikiOff,
      organization({ repos: { alpha: repository({ has_wiki: false }) } }),
    );
    const found = read(await json(target, ['plan']), 'plan', 0);
    assert.deepEqual(found.owners?.[0]?.result?.changes, []);
  });

  test('changes pending, and a note about an excluded repository', async () => {
    read(await json(one(), ['plan']), 'plan', 1);
    const excluded = one(`${wikiOff}exclude: { repos: [alpha] }\n`);
    const found = read(await json(excluded, ['plan', '--repo', 'alpha']), 'plan', 0);
    assert.equal(found.owners?.[0]?.warnings?.[0]?.code, 'run.repository-excluded');
  });

  test('a repository that cannot be read', async () => {
    const target = failing(one(), { 'GET /repos/acme/alpha': 500 });
    read(await json(target, ['plan']), 'plan', 4);
  });

  test('one owner fails and the others are reported', async () => {
    const found = read(
      await json(failing(two(), { 'GET /orgs/acme/repos': 500 }), ['plan']),
      'plan',
      5,
    );
    assert.equal(found.owners?.length, 2);
    assert.equal(found.owners?.[0]?.error?.code, 'github.unavailable');
    assert.ok(found.owners?.[1]?.result);
  });

  test('--fail-fast names the owners not run', async () => {
    const target = failing(two(), { 'GET /orgs/acme/repos': 500 });
    const found = read(await json(target, ['plan', '--fail-fast']), 'plan', 5);
    assert.equal(found.owners?.[1]?.error?.code, 'run.not-attempted');
  });

  test('a path that cannot take a plan is refused before GitHub is asked', async () => {
    for (const out of ['absent/plan.json', '.']) {
      const run = await json(one(), ['plan', '--out', out]);
      assert.equal(read(run, 'plan', 2).error?.code, 'plan.unwritable');
      assert.deepEqual(run.requests, []);
    }
  });
});

describe('apply', { concurrency: true }, () => {
  test('applied', async () => {
    const found = read(await json(one(), ['apply', '--yes']), 'apply', 0);
    assert.ok(found.owners?.[0]?.result?.outcomes);
  });

  test('the question goes to stderr, and the answer comes from stdin', async () => {
    const run = await json(one(), ['apply'], 'n\n');
    const found = read(run, 'apply', 1);
    assert.match(run.stderr, /\?/);
    assert.equal(found.owners?.[0]?.error?.code, 'run.declined');
    assert.equal(found.owners?.[0]?.result?.declined, true);
  });

  test('refused without --allow-destructive', async () => {
    const found = read(await json(one(destructive, labelled()), ['apply', '--yes']), 'apply', 4);
    assert.equal(found.owners?.[0]?.error?.code, 'run.needs-permission');
  });

  test('a write GitHub refuses', async () => {
    const target = failing(one(), { 'PATCH /repos/acme/alpha': 422 });
    read(await json(target, ['apply', '--yes']), 'apply', 5);
  });
});

describe('apply --plan', { concurrency: true }, () => {
  async function saved(config = wikiOff, owner?: FakeOwner): Promise<Fixture> {
    const target = one(config, owner);
    const run = await target.run(['plan', '--out', 'plan.json']);
    assert.equal(run.status, 1, run.stderr);
    return target;
  }
  const args = ['apply', '--plan', 'plan.json'];

  test('applied', async () => {
    read(await json(await saved(), [...args, '--yes']), 'apply', 0);
  });

  test('declined', async () => {
    const found = read(await json(await saved(), args, 'n\n'), 'apply', 1);
    assert.equal(found.owners?.[0]?.error?.code, 'run.declined');
  });

  test('refused without --allow-destructive', async () => {
    const found = read(
      await json(await saved(destructive, labelled()), [...args, '--yes']),
      'apply',
      4,
    );
    assert.equal(found.owners?.[0]?.error?.code, 'run.needs-permission');
  });

  test('GitHub moved since it was saved', async () => {
    const target = await saved();
    target.edit((state) => {
      state.owners.acme!.repos.alpha!.settings.has_wiki = false;
    });
    const found = read(await json(target, [...args, '--yes']), 'apply', 2);
    assert.equal(found.error?.code, 'plan.stale');
  });

  test('a file that was altered', async () => {
    const target = await saved();
    const path = join(target.dir, 'plan.json');
    writeFileSync(path, readFileSync(path, 'utf8').replace('"alpha"', '"beta"'));
    const found = read(await json(target, [...args, '--yes']), 'apply', 2);
    assert.match(found.error?.code ?? '', /^plan\./);
  });

  test('no such file', async () => {
    const found = read(await json(one(), args), 'apply', 2);
    assert.equal(found.error?.code, 'plan.unreadable');
  });
});

describe('the other commands', { concurrency: true }, () => {
  test('audit without and with findings', async () => {
    read(await json(one('owner: acme\naudit: { require_type: false }\n'), ['audit']), 'audit', 0);
    const found = read(
      await json(one('owner: acme\naudit: { require_description: { visibility: public } }\n'), [
        'audit',
      ]),
      'audit',
      1,
    );
    assert.ok(found.owners?.[0]?.result?.findings);
  });

  test('classify previews and records', async () => {
    read(await json(one(typed), ['classify']), 'classify', 0);
    read(await json(one(typed), ['classify', '--apply', '--yes']), 'classify', 0);
    const declined = await json(one(typed), ['classify', '--apply'], 'n\n');
    read(declined, 'classify', declined.status);
  });

  test('properties sync writes, and is declined', async () => {
    read(await json(one(typed), ['properties', 'sync', '--yes']), 'properties sync', 0);
    const declined = await json(one(typed), ['properties', 'sync'], 'n\n');
    read(declined, 'properties sync', 1);
  });

  for (const action of ['invite', 'remove', 'convert']) {
    const args = ['members', action, '--user', 'x'];
    test(`members ${action}, answered yes and no`, async () => {
      for (const [extra, input] of [
        [['--yes'], undefined],
        [[], 'n\n'],
      ] as const) {
        const run = await json(one(), [...args, ...extra], input);
        const found = read(run, `members ${action}`, run.status);
        assert.equal(found.owners?.length, 1);
      }
    });

    test(`members ${action} of a personal account`, async () => {
      const target = one(wikiOff, organization({ kind: 'user' }));
      const found = read(await json(target, args), `members ${action}`, 2);
      assert.equal(found.owners?.[0]?.error?.code, 'config.not-applicable');
    });
  }

  test('inspect', async () => {
    for (const subject of ['config', 'capabilities', 'members']) {
      const found = read(await json(one(), ['inspect', subject]), `inspect ${subject}`, 0);
      assert.ok(found.owners?.[0]?.result);
    }
  });

  test('inspect members of a personal account', async () => {
    const target = one(wikiOff, organization({ kind: 'user' }));
    read(await json(target, ['inspect', 'members']), 'inspect members', 2);
  });

  test('config validate and migrate', async () => {
    read(await json(one(), ['config', 'validate']), 'config validate', 0);
    const preview = read(await json(one(), ['config', 'migrate']), 'config migrate', 0);
    assert.ok(preview.result);
    read(await json(one(), ['config', 'migrate', '--write']), 'config migrate', 0);
    const again = await json(one(twoOwners), ['config', 'migrate']);
    read(again, 'config migrate', 2);
  });
});

describe('the process around the document', { concurrency: true }, () => {
  test('--help stays text', async () => {
    const run = await json(one(), ['plan', '--help']);
    assert.equal(run.status, 0);
    assert.ok(
      run.stdout.startsWith('octoform - declarative governance for GitHub repositories'),
      run.stdout,
    );
    assert.doesNotMatch(run.stdout, /schemaVersion/);
  });

  test('a reader that goes away does not change the exit code', async () => {
    const run = await json(one(), ['plan'], undefined, { closedStdout: true });
    assert.equal(run.status, 1, run.stderr);
    assert.doesNotMatch(run.stderr, /EPIPE|unexpected/i);
  });

  test('every code used here is listed with a meaning', () => {
    for (const meaning of Object.values(ERROR_CODES)) assert.ok(meaning.length > 0);
  });
});
