/** Nothing of a configuration file is repeated when the YAML parser has something to say. */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { migrateToMultiOwner } from '../src/config/migrate.js';
import { loadConfigWithSources } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

interface Document {
  error?: { code: string; message: string };
  warnings?: Array<{ code: string; message: string }>;
}

const ESCAPE = String.fromCharCode(27);
const token = `ghp_${'a1B2'.repeat(9)}`;
const marker = 'Pasted-Value';

const organization: FakeOwner = {
  id: 11,
  kind: 'org',
  settings: {},
  repos: {},
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
};

const held = (config: string): Fixture => fixture(config, { acme: organization });

function silent(run: CliRun, ...written: string[]): void {
  const printed = `${run.stdout}${run.stderr}`;
  for (const text of [ESCAPE, 'Warning:', ...written]) {
    assert.ok(!printed.includes(text), JSON.stringify(printed));
  }
}

const warned = `owner: acme\ndefaults:\n  repo:\n    description: !x ${marker} # ${ESCAPE}[8m\n`;

/** Each breaks the parser, or what turns its document into data, on a line of its own. */
const BROKEN: ReadonlyArray<readonly [string, string]> = [
  ['a second colon', `a: ${marker}: ${token}`],
  ['an alias with no anchor', `a: *${token}`],
  ['an open quote', `a: "${token} ${ESCAPE}[8m`],
  ['an invalid escape', `a: "\\q ${token}"`],
  ['a repeated key', `${marker}: 1\n${marker}: 2`],
  ['a tag handle never declared', `a: !${marker}!x 1`],
  ['a block header', `a: |${marker}\n  b`],
  ['a reserved character', `a: @${token}`],
  ['a second document', `a: 1\n---\nb: ${token}`],
];

describe('a configuration that is not YAML', () => {
  for (const [name, broken] of BROKEN) {
    test(`is refused with a position and without its text: ${name}`, async () => {
      const fixed = held(`owner: acme\n${broken}\n`);
      for (const format of ['text', 'json']) {
        const run = await fixed.run(['config', 'validate', '--format', format]);
        assert.equal(run.status, 2, run.stderr);
        assert.match(`${run.stdout}${run.stderr}`, /is not valid YAML at line \d+, column \d+: /u);
        silent(run, token, marker);
      }
    });
  }

  test('is refused the same way in an import', async () => {
    const fixed = held('owner: acme\nimports: [more.yml]\n');
    writeFileSync(join(fixed.dir, 'more.yml'), `a: *${token}\n`, 'utf8');
    const run = await fixed.run(['config', 'validate', '--format', 'json']);
    const { error } = JSON.parse(run.stdout) as Document;
    assert.equal(error?.code, 'config.invalid');
    assert.match(error?.message ?? '', /more\.yml is not valid YAML at line 1, column 4: /u);
    silent(run, token);
  });

  test('is not quoted by the migration either', () => {
    for (const [name, broken] of BROKEN) {
      assert.throws(
        () => migrateToMultiOwner(`owner: acme\n${broken}\n`, 'octoform.yml'),
        (error: Error) => !error.message.includes(token) && !error.message.includes(marker),
        name,
      );
    }
  });
});

describe('what the parser only warns about', () => {
  test('is accepted and reported with a position, in text and in JSON', async () => {
    const fixed = held(warned);
    const text = await fixed.run(['config', 'validate']);
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stderr, /Note: The YAML parser warns about .*octoform\.yml at line 4/u);
    silent(text, marker);

    const run = await fixed.run(['config', 'validate', '--format', 'json']);
    const { warnings = [] } = JSON.parse(run.stdout) as Document;
    assert.equal(warnings[0]?.code, 'config.yaml-warning');
    assert.match(warnings[0]?.message ?? '', /octoform\.yml at line 4, column 18: /u);
    silent(run, marker);
  });

  test('is reported for an import, once, by a command that contacts GitHub', async () => {
    const fixed = held('owner: acme\nimports: [more.yml, more.yml]\n');
    writeFileSync(join(fixed.dir, 'more.yml'), warned, 'utf8');
    const run = await fixed.run(['plan', '--format', 'json']);
    const { warnings = [] } = JSON.parse(run.stdout) as Document;
    const found = warnings.filter((warning) => warning.code === 'config.yaml-warning');
    assert.equal(found.length, 1, run.stderr);
    assert.match(found[0]?.message ?? '', /more\.yml at line 4/u);
    silent(run, marker);
  });

  test('does not print a token that the loader then refuses', async () => {
    const fixed = held(`owner: acme\ndefaults: { repo: { description: !env ${token} } }\n`);
    for (const format of ['text', 'json']) {
      const run = await fixed.run(['config', 'validate', '--format', format]);
      assert.equal(run.status, 2);
      assert.match(`${run.stdout}${run.stderr}`, /looks like a GitHub token/u);
      silent(run, token);
    }
  });

  test('is returned to a caller of the library', () => {
    const fixed = held(warned);
    const { warnings } = loadConfigWithSources(join(fixed.dir, 'octoform.yml'));
    assert.deepEqual(
      warnings.map((warning) => warning.code),
      ['config.yaml-warning'],
    );
  });
});
