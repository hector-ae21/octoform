/** Text from outside cannot act on the terminal or forge a line of a report. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { asShown, asWritten, external, printable, terminalSafe } from '../src/report/format.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

const ESCAPE = String.fromCharCode(0x1b);
const CSI = String.fromCharCode(0x9b);
const FORGED = 'Forged line.';
const hostile = `bad${ESCAPE}[2K${CSI}\r\n${FORGED}`;
const shown = `bad\\x1b[2K\\x9b\\x0d\\x0a${FORGED}`;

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
        labels: [{ name: hostile, color: 'cccccc' }],
      },
    },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

const config = `owner: acme
defaults:
  features: { wiki: false }
  labels: [{ name: ${JSON.stringify(hostile)}, mode: absent }]
`;

const target = (): Fixture => fixture(config, { acme: organization() });

function assertHarmless(run: CliRun): void {
  for (const stream of [run.stdout, run.stderr]) {
    assert.ok(!stream.includes(ESCAPE) && !stream.includes(CSI), JSON.stringify(stream));
    assert.ok(
      stream.split('\n').every((line) => !line.trimStart().startsWith(FORGED)),
      JSON.stringify(stream),
    );
  }
}

function failing(route: string, status: number): Fixture {
  const failed = target();
  failed.edit((state) => {
    state.failures = { [route]: status };
    state.messages = { [route]: hostile };
  });
  return failed;
}

describe('text from outside is printed escaped', { concurrency: true }, () => {
  test('layout survives, and values from outside do not', () => {
    assert.equal(terminalSafe(`a\tb\r\nc\rd${ESCAPE}`), 'a\tb\r\nc\\x0dd\\x1b');
    const message = `Cannot read:\n  ${external('x\ny')}`;
    assert.equal(asShown(message), 'Cannot read:\n  x\\x0ay');
    assert.equal(asWritten(message), 'Cannot read:\n  x\ny');
  });

  for (const args of [['plan'], ['apply', '--yes', '--allow-destructive'], ['apply', '--yes']]) {
    test(`a label name in ${args.join(' ')}`, async () => {
      const run = await target().run(args);
      assertHarmless(run);
      assert.ok(`${run.stdout}${run.stderr}`.includes(`labels.${shown}`), run.stdout + run.stderr);
    });
  }

  test('a label name stays as it is in the document', async () => {
    const run = await target().run(['plan', '--format', 'json']);
    const document = JSON.parse(run.stdout) as {
      owners: Array<{ result: { changes: Array<{ key: string }> } }>;
    };
    assert.ok(document.owners[0]?.result.changes.some(({ key }) => key === `labels.${hostile}`));
  });

  for (const [name, route, args] of [
    ['an owner that fails', 'GET /orgs/acme/repos', ['plan']],
    ['a run that ends', 'GET /user', ['apply', '--yes']],
    ['a repository that cannot be read', 'GET /repos/acme/alpha', ['plan']],
    ['a write that fails', 'PATCH /repos/acme/alpha', ['apply', '--yes']],
  ] as const) {
    test(`a GitHub error message: ${name}`, async () => {
      const run = await failing(route, 422).run([...args]);
      assert.notEqual(run.status, 0);
      assertHarmless(run);
      assert.ok(`${run.stdout}${run.stderr}`.includes(shown), run.stdout + run.stderr);
    });
  }

  for (const args of [
    ['plan', '--config', hostile],
    ['config', 'validate', '--config', hostile],
    ['config', 'migrate', '--config', hostile],
    ['apply', '--plan', hostile],
    ['plan', `--${hostile}`],
    [hostile],
  ]) {
    test(`an argument: ${args.slice(0, -1).join(' ') || 'the command'}`, async () => {
      const run = await target().run(args);
      assert.equal(run.status, 2, run.stdout + run.stderr);
      assertHarmless(run);
    });
  }

  test('a path stays as it is in the document', async () => {
    const run = await target().run(['plan', '--config', hostile, '--format', 'json']);
    const document = JSON.parse(run.stdout) as { error: { message: string } };
    assert.ok(document.error.message.endsWith(hostile), document.error.message);
    assert.ok(run.stderr.includes(shown), run.stderr);
  });
});

test('characters that hide text are shown escaped, beyond four digits too', () => {
  const hidden = [0xad, 0x2061, 0x2062, 0x2063, 0x2064, 0xe0000, 0xe0041, 0xe007f];
  const shown = printable(`a${String.fromCodePoint(...hidden)}b`);

  assert.equal(shown, 'a\\u00ad\\u2061\\u2062\\u2063\\u2064\\u{e0000}\\u{e0041}\\u{e007f}b');
});
