/**
 * A value of the wrong type is refused when the configuration loads, by the
 * loader and by the published schema alike.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { Ajv } from 'ajv';
import { parse } from 'yaml';
import { loadConfig } from '../src/config/resolve.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-types-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const validate = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync('reference/config.schema.json', 'utf8')) as object,
);

let counter = 0;

function load(text: string): ReturnType<typeof loadConfig> {
  const file = join(dir, `file-${counter++}.yml`);
  writeFileSync(file, text, 'utf8');
  return loadConfig(file);
}

const policy = (...lines: string[]): string =>
  `owner: acme\ndefaults:\n${lines.map((line) => `  ${line}\n`).join('')}`;

const organization = (...lines: string[]): string =>
  `owner: acme\norganization:\n${lines.map((line) => `  ${line}\n`).join('')}`;

const ruleset = (rule: string): string => policy(`rulesets: [{ name: main, ${rule} }]`);

const ACCEPTED: Array<[string, string]> = [
  ['a boolean', policy('features: { wiki: false }')],
  ['null, which stops managing a toggle', policy('features: { wiki: null }')],
  ['null, which stops managing a text', policy('repo: { description: null }')],
  ['null in a map, which stops managing the entry', policy('properties: { tier: null }')],
  ['a word of YAML 1.1 where text is expected', policy('repo: { description: on }')],
  ['a quoted number', policy("repo: { description: '2024' }")],
  ['an empty text, which clears a property', policy("properties: { tier: '' }")],
  ['a list of texts as a property value', policy("properties: { tier: [a, 'true'] }")],
  [
    'a list as the default of a property definition',
    organization('properties:', '  tier: { value_type: multi_select, default_value: [a] }'),
  ],
  ['a color written in quotes', policy("labels: [{ name: bug, color: '000000' }]")],
  ['a date without quotes', policy('milestones: [{ title: v1, due: 2030-01-01 }]')],
  ['no approvals', ruleset('required_approvals: 0')],
  ['role ids', ruleset('bypass: [{ roles: [5] }]')],
];

const REFUSED: Array<[string, string, RegExp]> = [
  [
    'a text for a toggle',
    policy('features: { wiki: maybe }'),
    /"defaults\.features\.wiki" must be true or false\./u,
  ],
  [
    'no for a toggle',
    policy('features: { wiki: no }'),
    /YAML reads "no" as text, so write true or false without quotes/u,
  ],
  ['a quoted boolean', policy("repo: { archived: 'true' }"), /without quotes/u],
  ['a number for a toggle', policy('merge: { allow_squash: 1 }'), /must be true or false/u],
  [
    'a number for a text',
    policy('repo: { name: 2024 }'),
    /"defaults\.repo\.name" must be text\. YAML reads it as a number, so write it in quotes/u,
  ],
  ['a boolean for a text', policy('repo: { description: true }'), /YAML reads it as a boolean/u],
  ['a number in a list', policy('repo: { topics: [a, 2024] }'), /topics\[1\]" must be text/u],
  ['an empty item of a list', policy('ensure_branches: [main, ~]'), /\[1\]" must be text/u],
  ['a number as a name', policy('labels: [{ name: 2024 }]'), /labels\[0\]\.name" must be text/u],
  ['a color YAML reads as a number', policy('labels: [{ name: a, color: 000000 }]'), /quotes/u],
  ['a boolean as a property value', policy('properties: { tier: true }'), /quotes/u],
  ['a number among property values', policy('properties: { tier: [1] }'), /quotes/u],
  ['a number as an access level', policy('access: { users: { eva: 1 } }'), /eva" must be text/u],
  ['an unknown merge method', ruleset('allowed_merge_methods: [Merge]'), /is "Merge"/u],
  ['a quoted number', ruleset("required_approvals: '2'"), /written without quotes/u],
  ['too many approvals', ruleset('required_approvals: 11'), /from 0 to 10/u],
  [
    'too many approvals for branch protection',
    policy('branch_protection: [{ branch: main, required_approvals: 7 }]'),
    /from 0 to 6/u,
  ],
  ['a queue too long', ruleset('merge_queue: { max_entries_to_build: 101 }'), /from 0 to 100/u],
  ['a file too large', ruleset('max_file_size: 101'), /from 1 to 100/u],
  ['a path too long', ruleset('max_file_path_length: 32768'), /from 1 to 32767/u],
  ['a role written as text', ruleset("bypass: [{ roles: ['5'] }]"), /whole number/u],
  ['a numeric account', 'owner: 2024\n', /"owner" must be text/u],
  ['a label without a name', policy('labels: [{}]'), /labels\[0\]" needs a "name"/u],
  ['a milestone without a title', policy('milestones: [{}]'), /needs a "title"/u],
  ['an environment without a name', policy('environments: [{}]'), /needs a "name"/u],
  ['a ruleset without a name', policy('rulesets: [{}]'), /needs a "name"/u],
  ['protection without a branch', policy('branch_protection: [{}]'), /needs a "branch"/u],
  ['a file without a path', policy('files: [{}]'), /needs a "path"/u],
  [
    'an organization ruleset without a name',
    organization('rulesets: [{ repositories: { include: [a] } }]'),
    /needs a "name"/u,
  ],
];

describe('values the loader and the schema accept', () => {
  for (const [name, text] of ACCEPTED) {
    test(name, () => {
      load(text);
      /** The schema states no `null` for a key that only the loader cancels. */
      if (!text.includes('description: null')) {
        assert.ok(validate(parse(text)), JSON.stringify(validate.errors));
      }
    });
  }
});

describe('values the loader and the schema refuse', () => {
  for (const [name, text, message] of REFUSED) {
    test(name, () => {
      assert.throws(() => load(text), message);
      assert.equal(validate(parse(text)), false);
    });
  }
});

test('a credential where a boolean belongs is not repeated', () => {
  const token = `ghp_${'a1B2'.repeat(9)}`;
  assert.throws(
    () => load(policy(`features: { wiki: ${token} }`)),
    (error: Error) => !error.message.includes(token),
  );
});
