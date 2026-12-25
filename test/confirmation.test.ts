/** What each command asks before it writes, and what `--yes` is allowed to skip. */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { formatListed, refuseUnauthorized, riskSummary } from '../src/commands/confirmation.js';
import { loadConfigWithSources } from '../src/config/resolve.js';
import type { Change } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

function repository(over: Partial<FakeRepository> = {}): FakeRepository {
  return { properties: {}, rulesets: [], ...over, settings: { has_wiki: true, ...over.settings } };
}

function organization(id: number, over: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id,
    kind: 'org',
    settings: {},
    repos: { alpha: repository() },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...over,
  };
}

const labelled = (id: number): FakeOwner =>
  organization(id, {
    repos: { alpha: repository({ labels: [{ name: 'obsolete', color: 'cccccc' }] }) },
  });

/** One normal change and one destructive one. */
const removing = `owner: acme
defaults:
  features: { wiki: false }
  labels: [{ name: obsolete, mode: absent }]
`;

const harmless = 'owner: acme\ndefaults: { features: { wiki: false } }\n';

/** Only `acme` has the label to remove. */
const mixed = `version: 1
defaults:
  features: { wiki: false }
  labels: [{ name: obsolete, mode: absent }]
owners:
  acme:
  globex:
`;

const acme = (config = removing): Fixture => fixture(config, { acme: labelled(11) });
const both = (): Fixture => fixture(mixed, { acme: labelled(11), globex: organization(12) });

function status(run: CliRun, expected: number): void {
  assert.equal(run.status, expected, run.stdout + run.stderr);
}

async function save(target: Fixture): Promise<void> {
  status(await target.run(['plan', '--out', 'plan.json']), 1);
}

const direct = ['apply', '--concurrency', '1'];
const saved = ['apply', '--plan', 'plan.json', '--concurrency', '1'];

for (const [name, command] of [
  ['apply', direct],
  ['apply --plan', saved],
] as const) {
  describe(`confirmation by risk: ${name}`, { concurrency: true }, () => {
    const make = async (config?: string): Promise<Fixture> => {
      const target = acme(config);
      if (command === saved) await save(target);
      return target;
    };
    const run = async (args: string[], input?: string, config?: string): Promise<CliRun> =>
      await (await make(config)).run([...command, ...args], input);

    test('counts, marks and recaps the destructive changes before asking', async () => {
      const asked = await run([], 'n\n');
      assert.match(asked.stdout, /Risk: 1 normal, 0 sensitive, 1 destructive\./);
      assert.match(asked.stdout, / {4}\[destructive\] labels\.obsolete/);
      assert.match(asked.stdout, / {4}features\.wiki/);
      assert.match(
        asked.stdout,
        /Destructive changes:\r?\n {2}acme\/alpha {2}\[destructive\] labels\.obsolete[^\n]*\r?\nApply 2 change\(s\), 1 destructive on acme\? Type acme to confirm: /,
      );
    });

    test('accepts the owner login in any case', async () => {
      const done = await run([], 'ACME\n');
      status(done, 0);
      assert.equal(done.writes.length, 2);
    });

    test('declines anything else, including y', async () => {
      for (const answer of ['y\n', 'globex\n', '\n']) {
        const declined = await run([], answer);
        status(declined, 1);
        assert.deepEqual(declined.writes, []);
        assert.match(declined.stdout, /Aborted\. Nothing was changed\./);
        assert.doesNotMatch(declined.stdout, /No answer was read/);
      }
    });

    test('says what an unattended run needs when stdin gives no answer', async () => {
      const declined = await run([]);
      status(declined, 1);
      assert.deepEqual(declined.writes, []);
      assert.match(declined.stdout, /an unattended run needs --yes and --allow-destructive\./);
    });

    test('--yes sends no write when a change is destructive', async () => {
      const refused = await run(['--yes']);
      status(refused, 4);
      assert.deepEqual(refused.writes, []);
      assert.match(refused.stdout, /Risk: 1 normal, 0 sensitive, 1 destructive\./);
      assert.match(
        refused.stderr,
        command === saved
          ? /Refused: nothing was applied\. /
          : /Refused: nothing was applied for acme\. /,
      );
      assert.match(refused.stderr, /acme\/alpha {2}\[destructive\] labels\.obsolete/);
      assert.match(refused.stderr, /--allow-destructive/);
    });

    test('--yes --allow-destructive applies without a question', async () => {
      const done = await run(['--yes', '--allow-destructive']);
      status(done, 0);
      assert.equal(done.writes.length, 2);
      assert.doesNotMatch(done.stdout, /\[y\/N\]|Type acme/);
    });

    test('--allow-destructive alone asks y/N', async () => {
      const declined = await run(['--allow-destructive'], 'n\n');
      status(declined, 1);
      assert.deepEqual(declined.writes, []);
      assert.match(declined.stdout, /Apply 2 change\(s\)\? \[y\/N\] /);
      const done = await run(['--allow-destructive'], 'y\n');
      status(done, 0);
      assert.equal(done.writes.length, 2);
    });

    test('asks y/N when nothing is destructive', async () => {
      const done = await run([], 'y\n', harmless);
      status(done, 0);
      assert.match(done.stdout, /Apply 1 change\(s\)\? \[y\/N\] /);
      assert.doesNotMatch(done.stdout, /Destructive changes:|\[destructive\]/);
      const declined = await run([], undefined, harmless);
      status(declined, 1);
      assert.match(declined.stdout, /an unattended run needs --yes\./);
    });
  });
}

test('apply --yes leaves out only the owner with destructive changes', async () => {
  const run = await both().run([...direct, '--yes']);
  status(run, 4);
  assert.deepEqual(
    run.writes.map((write) => `${write.method} ${write.path}`),
    ['PATCH /repos/globex/alpha'],
  );
  assert.match(run.stderr, /nothing was applied for acme\./);
  assert.doesNotMatch(run.stderr, /nothing was applied for globex/);
});

test('apply --plan --yes refuses the whole file, naming every destructive change', async () => {
  const target = fixture(`${mixed}  initech:\n`, {
    acme: labelled(11),
    globex: labelled(12),
    initech: organization(13),
  });
  await save(target);
  const run = await target.run([...saved, '--yes']);
  status(run, 4);
  assert.deepEqual(run.writes, []);
  assert.match(run.stderr, /Refused: nothing was applied\. --yes/);
  assert.match(run.stderr, /acme\/alpha {2}\[destructive\] labels\.obsolete/);
  assert.match(run.stderr, /globex\/alpha {2}\[destructive\] labels\.obsolete/);
});

function change(risk: Change['risk']): Change {
  return {
    id: 'acme/alpha#key',
    owner: 'acme',
    repo: 'alpha',
    key: 'key',
    operation: 'update',
    risk,
    prerequisites: [],
    from: 'a',
    to: 'b',
  };
}

test('a cost change is confirmed as a destructive one', () => {
  assert.equal(formatListed(change('cost')), '[destructive] key: a -> b');
  assert.equal(riskSummary([change('cost')]), 'Risk: 0 normal, 0 sensitive, 1 destructive.');
  const error = console.error;
  console.error = () => {};
  try {
    const changes = [change('cost')];
    assert.equal(
      refuseUnauthorized(changes, { yes: true }, 'nothing was applied'),
      'nothing was applied. --yes does not authorize destructive changes:\n  acme/alpha  key\n' +
        'Add --allow-destructive to apply them with the rest.',
    );
    const allowed = { yes: true, allowDestructive: true };
    assert.equal(refuseUnauthorized(changes, allowed, 'nothing was applied'), undefined);
    assert.equal(refuseUnauthorized(changes, {}, 'nothing was applied'), undefined);
  } finally {
    console.error = error;
  }
});

const classifying = `owner: acme
classify:
  property: kind
  rules: [{ type: lib, when: { visibility: public } }]
types: { lib: {} }
repos: { alpha: { type: lib } }
`;

const unclassified = (): FakeOwner =>
  organization(11, { repos: { alpha: repository(), beta: repository() } });

/** Every request that changes something comes after every one that reads. */
function assertReadsFirst(run: CliRun): void {
  const methods = run.requests.map((request) => request.method === 'GET');
  assert.ok(methods.lastIndexOf(true) < methods.indexOf(false), JSON.stringify(run.requests));
}

describe('classify --apply', { concurrency: true }, () => {
  const make = (): Fixture => fixture(classifying, { acme: unclassified() });

  test('shows what it would record and writes nothing when declined', async () => {
    for (const input of ['n\n', undefined]) {
      const run = await make().run(['classify', '--apply'], input);
      status(run, 1);
      assert.deepEqual(run.writes, []);
      assert.match(run.stdout, /recorded in the "kind" property of acme/);
      assert.match(run.stdout, /Record 1 proposal\(s\) on acme\? \[y\/N\] /);
    }
  });

  for (const [name, args, input] of [
    ['y', ['classify', '--apply'], 'y\n'],
    ['--yes', ['classify', '--apply', '--yes'], undefined],
  ] as const) {
    test(`records them with ${name}, after every read`, async () => {
      const run = await make().run([...args], input);
      status(run, 0);
      assert.equal(run.writes.length, 1);
      assertReadsFirst(run);
    });
  }

  test('asks nothing when there is nothing to record', async () => {
    const owner = organization(11);
    owner.repos.alpha!.properties.kind = 'lib';
    const run = await fixture(classifying, { acme: owner }).run(['classify', '--apply']);
    status(run, 0);
    assert.deepEqual(run.writes, []);
    assert.doesNotMatch(run.stdout, /\[y\/N\]/);
  });
});

describe('properties sync', { concurrency: true }, () => {
  const stored = { value_type: 'single_select', allowed_values: ['lib'] };
  const make = (owner = organization(11)): Fixture => fixture(classifying, { acme: owner });

  test('shows the schema and values and writes nothing when declined', async () => {
    for (const input of ['n\n', undefined]) {
      const run = await make().run(['properties', 'sync'], input);
      status(run, 1);
      assert.deepEqual(run.writes, []);
      assert.match(run.stdout, /schema: to be created: single_select; allowed_values=lib/);
      assert.match(run.stdout, /Values to record:\r?\n {2}lib: alpha/);
      assert.match(run.stdout, /Write the "kind" schema and 1 value\(s\) to acme\? \[y\/N\] /);
    }
  });

  for (const [name, args, input] of [
    ['y', ['properties', 'sync'], 'y\n'],
    ['--yes', ['properties', 'sync', '--yes'], undefined],
  ] as const) {
    test(`writes both with ${name}, after every read`, async () => {
      const run = await make().run([...args], input);
      status(run, 0);
      assert.deepEqual(
        run.writes.map((write) => write.path),
        ['/orgs/acme/properties/schema/kind', '/orgs/acme/properties/values'],
      );
      assertReadsFirst(run);
    });
  }

  test('does not write a schema that already matches', async () => {
    const run = await make(organization(11, { properties: { kind: stored } })).run(
      ['properties', 'sync'],
      'y\n',
    );
    status(run, 0);
    assert.match(run.stdout, /Write 1 value\(s\) to acme\?/);
    assert.deepEqual(
      run.writes.map((write) => write.path),
      ['/orgs/acme/properties/values'],
    );
  });

  test('asks nothing when there is nothing to write', async () => {
    const owner = organization(11, { properties: { kind: stored } });
    owner.repos.alpha!.properties.kind = 'lib';
    const run = await make(owner).run(['properties', 'sync']);
    status(run, 0);
    assert.deepEqual(run.writes, []);
    assert.doesNotMatch(run.stdout, /\[y\/N\]/);
  });

  test('writes nothing when the recorded values cannot be read', async () => {
    const target = make();
    target.edit((state) => {
      state.failures['GET /orgs/acme/properties/values'] = 403;
    });
    const run = await target.run(['properties', 'sync', '--yes']);
    status(run, 4);
    assert.deepEqual(run.writes, []);
  });
});

describe('the single-owner note', { concurrency: true }, () => {
  const note = /this configuration uses the single "owner" form[^\n]*octoform config migrate/g;
  const make = (config = harmless): Fixture => fixture(config, { acme: organization(11) });

  for (const args of [
    ['plan'],
    ['audit'],
    ['apply', '--yes'],
    ['config', 'validate'],
    ['inspect', 'config'],
  ]) {
    test(`${args.join(' ')} prints it once, on stderr`, async () => {
      const run = await make().run(args);
      assert.equal(run.stderr.match(note)?.length, 1, run.stderr);
      assert.doesNotMatch(run.stdout, note);
    });
  }

  test('apply --plan prints it once', async () => {
    const target = make();
    await save(target);
    const run = await target.run(['apply', '--plan', 'plan.json', '--yes']);
    status(run, 0);
    assert.equal(run.stderr.match(note)?.length, 1, run.stderr);
  });

  test('config migrate and the owners form do not print it', async () => {
    assert.doesNotMatch((await make().run(['config', 'migrate'])).stderr, note);
    const run = await make('version: 1\nowners:\n  acme:\n').run(['plan']);
    assert.doesNotMatch(run.stderr, note);
  });

  test('loading the configuration reports the form and prints nothing', (t) => {
    const log = t.mock.method(console, 'log');
    const error = t.mock.method(console, 'error');
    const path = join(make().dir, 'octoform.yml');
    assert.equal(loadConfigWithSources(path).singleOwnerForm, true);
    writeFileSync(path, 'version: 1\nowners:\n  acme:\n');
    assert.equal(loadConfigWithSources(path).singleOwnerForm, false);
    assert.equal(log.mock.callCount() + error.mock.callCount(), 0);
  });
});

describe('properties sync over a property of another type', () => {
  test('is blocked and writes nothing', async () => {
    const owner = organization(11, { properties: { kind: { value_type: 'string' } } });
    const run = await fixture(classifying, { acme: owner }).run(['properties', 'sync', '--yes']);

    status(run, 4);
    assert.deepEqual(run.writes, []);
    assert.match(run.stderr, /does not allow changing the type/);
  });
});
