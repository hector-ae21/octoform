/** A list that names one thing twice is refused while the configuration loads. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ConfigError, loadConfig } from '../src/config/resolve.js';
import type { ResolvedConfig } from '../src/types/index.js';

function load(yaml: string, files: Record<string, string> = {}): ResolvedConfig {
  const dir = mkdtempSync(join(tmpdir(), 'octoform-duplicates-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  writeFileSync(join(dir, 'octoform.yml'), yaml);
  return loadConfig(join(dir, 'octoform.yml'));
}

function refused(yaml: string, message: RegExp): void {
  assert.throws(
    () => load(yaml, { 'seed.txt': 'x' }),
    (error: Error) => {
      assert.ok(error instanceof ConfigError, error.stack);
      assert.match(error.message, message);
      return true;
    },
  );
}

const file = (body: string): string => `owner: acme\n${body}\n`;

for (const [title, body, message] of [
  [
    'a label in two spellings',
    'defaults: { labels: [{ name: bug }, { name: Bug }] }',
    /"defaults\.labels" declares both "bug" and "Bug", which are one name to GitHub/,
  ],
  [
    'a label declared present and absent',
    'defaults: { labels: [{ name: bug }, { name: bug, mode: absent }] }',
    /"defaults\.labels" declares "bug" twice/,
  ],
  [
    'a milestone title',
    'types: { lib: { milestones: [{ title: v1 }, { title: v1 }] } }',
    /"types\.lib\.milestones" declares "v1" twice/,
  ],
  [
    'an environment in two spellings',
    'repos: { site: { environments: [{ name: prod }, { name: Prod }] } }',
    /"repos\.site\.environments" declares both "prod" and "Prod"/,
  ],
  [
    'a reviewer',
    'defaults: { environments: [{ name: prod, reviewers: [ana, Ana] }] }',
    /"defaults\.environments\[0\]\.reviewers" declares both "ana" and "Ana"/,
  ],
  [
    'a ruleset name',
    'defaults: { rulesets: [{ name: main }, { name: main }] }',
    /"defaults\.rulesets" declares "main" twice/,
  ],
  [
    'a bypass actor',
    'defaults: { rulesets: [{ name: main, bypass: [{ teams: [core, Core] }] }] }',
    /"defaults\.rulesets\[0\]\.bypass\[0\]\.teams" declares both/,
  ],
  [
    'a protected branch',
    'defaults: { branch_protection: [{ branch: main }, { branch: main }] }',
    /"defaults\.branch_protection" declares "main" twice/,
  ],
  [
    'a push restriction',
    'defaults: { branch_protection: [{ branch: main, restrict_pushes: { users: [ana, ana] } }] }',
    /"defaults\.branch_protection\[0\]\.restrict_pushes\.users" declares "ana" twice/,
  ],
  [
    'a file path, even on two branches',
    'defaults: { files: [{ path: a, from: seed.txt }, { path: a, from: seed.txt, branch: dev }] }',
    /"defaults\.files" declares "a" twice/,
  ],
  [
    'an ensured branch',
    'defaults: { ensure_branches: [dev, dev] }',
    /"defaults\.ensure_branches" declares "dev" twice/,
  ],
  [
    'a list brought in by a named policy',
    'policies: { base: { labels: [{ name: a }, { name: a }] } }\ndefaults: { policies: [base] }',
    /"defaults\.labels" declares "a" twice/,
  ],
  [
    'an organization ruleset',
    'organization: { rulesets: [{ name: main }, { name: main }] }',
    /"organization\.rulesets" declares "main" twice/,
  ],
  [
    'a team member',
    'organization: { teams: { core: { membership: { members: [ana, ANA] } } } }',
    /"organization\.teams\.core\.membership\.members" declares both "ana" and "ANA"/,
  ],
  [
    'a role holder',
    'organization: { roles: { auditor: { teams: [core, core] } } }',
    /"organization\.roles\.auditor\.teams" declares "core" twice/,
  ],
] as const) {
  test(`${title} listed twice is refused`, () => refused(file(body), message));
}

test('the path names the owner the list belongs to', () => {
  refused(
    'version: 1\nowners: { acme: { defaults: { ensure_branches: [a, a] } } }',
    /"owners\.acme\.defaults\.ensure_branches"/,
  );
});

test('names GitHub tells apart by case stay apart', () => {
  load(
    file(
      'defaults: { ensure_branches: [dev, Dev], milestones: [{ title: v1 }, { title: V1 }], ' +
        'branch_protection: [{ branch: main }, { branch: Main }] }',
    ),
  );
});

test('two layers that name one entry stay valid', () => {
  const config = load(
    file('imports: [base.yml]\ndefaults: { labels: [{ name: bug }] }\nrepos: { site: {} }'),
    { 'base.yml': 'defaults: { labels: [{ name: Bug }] }\n' },
  );
  assert.deepEqual(config.owners[0]?.defaults?.labels, [{ name: 'bug' }]);
});
