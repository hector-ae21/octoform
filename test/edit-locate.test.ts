import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { parseEditKey } from '../src/config/edit/key.js';
import { locateEdit } from '../src/config/edit/locate.js';
import { editYaml } from '../src/config/edit/text.js';
import { loadConfigWithOverrides, loadConfigWithSources } from '../src/config/resolve.js';
import type { EditKey, EditTarget } from '../src/types/index.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-locate-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let counter = 0;

/** Write a set of files under a new folder and return the path of `main.yml`. */
function project(files: Record<string, string[]>): string {
  const folder = join(dir, `p${counter++}`, 'config');
  for (const [name, lines] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), `${lines.join('\n')}\n`, 'utf8');
  }
  return join(folder, 'main.yml');
}

const issues = parseEditKey('features.issues', 'x');

function target(main: string, key: EditKey = issues, owner = 'a'): EditTarget {
  const result = locateEdit(main, owner, key);
  assert.ok(result.ok, result.ok ? '' : result.refusal.detail);
  return result.target;
}

test('the file that declares the longest part of the key is edited', () => {
  const main = project({
    'main.yml': ['owner: a', 'imports: [base.yml, more.yml]', 'repos:', '  y: {}'],
    'base.yml': ['repos:', '  x:', '    features:', '      wiki: true'],
    'more.yml': ['repos:', '  x:', '    manage: true'],
  });
  const found = target(main);
  assert.equal(found.file, join(dirname(main), 'base.yml'));
  assert.equal(found.keep, 2);
  assert.equal(found.overriding, undefined);
});

test('between equals the given file wins over imports, and later imports over earlier', () => {
  const files = {
    'one.yml': ['repos:', '  x:', '    manage: true'],
    'two.yml': ['repos:', '  X:', '    manage: true'],
  };
  const imported = project({ ...files, 'main.yml': ['owner: a', 'imports: [one.yml, two.yml]'] });
  assert.equal(target(imported).file, join(dirname(imported), 'two.yml'));
  const own = project({
    ...files,
    'main.yml': ['owner: a', 'imports: [one.yml, two.yml]', 'repos:', '  x: {}'],
  });
  assert.equal(target(own).file, own);
});

test('the given file is chosen when nothing declares any of the key', () => {
  const main = project({
    'main.yml': ['owner: a', 'imports: [base.yml]'],
    'base.yml': ['defaults:', '  features:', '    issues: true'],
  });
  assert.equal(target(main).file, main);
});

test('with owners only the block of the owner is looked at', () => {
  const main = project({
    'main.yml': [
      'version: 1',
      'imports: [base.yml, org.yml]',
      'owners:',
      '  Acme: {}',
      '  other:',
      '    repos:',
      '      x:',
      '        features:',
      '          issues: true',
    ],
    'base.yml': ['organization:', '  profile:', '    name: shared'],
    'org.yml': ['owners:', '  acme:', '    repos:', '      x: {}'],
  });
  const found = target(main, issues, 'ACME');
  assert.equal(found.file, join(dirname(main), 'org.yml'));
  assert.deepEqual(
    found.steps.map((step) => step.name),
    ['owners', 'Acme', 'repos', 'x', 'features', 'issues'],
  );
  assert.equal(found.keep, 4);
  const profile = parseEditKey('organization.profile.name');
  assert.equal(target(main, profile, 'acme').file, main);
});

test('a file outside the folder of the configuration is shared', () => {
  const main = project({
    'main.yml': ['owner: a', 'imports: [../shared.yml]'],
    '../shared.yml': ['repos:', '  x:', '    manage: true'],
  });
  const result = locateEdit(main, 'a', issues);
  assert.ok(!result.ok);
  assert.equal(result.refusal.reason, 'shared');
  assert.match(result.refusal.detail, /features\.issues.*shared\.yml/);
});

test('an owner the configuration does not declare is refused', () => {
  const result = locateEdit(project({ 'main.yml': ['owner: a'] }), 'b', issues);
  assert.ok(!result.ok);
  assert.equal(result.refusal.reason, 'unknown-owner');
});

test('a later file that replaces what is on the way is reported', () => {
  const main = project({
    'main.yml': ['owner: a', 'imports: [base.yml]', 'repos:', '  x:', '    labels: []'],
    'base.yml': ['repos:', '  x:', '    labels:', '      - name: bug'],
  });
  const found = target(main, parseEditKey('labels[bug].color', 'x'));
  assert.equal(found.file, join(dirname(main), 'base.yml'));
  assert.equal(found.overriding, main);
});

test('an edited text is loaded from memory without being written', () => {
  const main = project({
    'main.yml': ['owner: a', 'imports: [base.yml]'],
    'base.yml': ['repos:', '  x:', '    features:', '      issues: true'],
  });
  const found = target(main);
  const before = readFileSync(found.file, 'utf8');
  const edited = editYaml(before, found.steps, { op: 'set', value: false }, { keep: found.keep });
  assert.ok(edited.ok);
  const loaded = loadConfigWithOverrides(main, new Map([[found.file, edited.text]]));
  assert.equal(loaded.config.owners[0]?.repos?.x?.features?.issues, false);
  assert.equal(readFileSync(found.file, 'utf8'), before);
  const disk = loadConfigWithSources(main).sourceDigests;
  assert.notEqual(loaded.sourceDigests[found.file], disk[found.file]);
  assert.equal(loaded.sourceDigests[main], disk[main]);
});
