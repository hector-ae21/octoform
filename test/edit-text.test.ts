import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { parseEditKey } from '../src/config/edit/key.js';
import { editYaml } from '../src/config/edit/text.js';
import type { EditOperation, RefusalReason, TextEditResult } from '../src/types/index.js';

const set = (value: unknown): EditOperation => ({ op: 'set', value });
const add = (value: string): EditOperation => ({ op: 'add', value });
const remove = (value: string): EditOperation => ({ op: 'remove', value });
const unset: EditOperation = { op: 'unset' };

/** Edit a key of the repository `x`, or of the organization. */
function edit(raw: string, key: string, operation: EditOperation): TextEditResult {
  const parsed = parseEditKey(key, key.startsWith('organization') ? undefined : 'x');
  return editYaml(raw, parsed.steps, operation, { keep: parsed.keep });
}

/** Lines of a file, each ended by a line break. */
const file = (...lines: string[]): string => `${lines.join('\n')}\n`;

const repo = (...lines: string[]): string =>
  file('owner: a', 'repos:', '  x:', ...lines.map((line) => `    ${line}`));

const cases: Array<[string, string, string, EditOperation, string]> = [
  [
    'a scalar, with comments above, beside and after',
    repo('features:', '  # above', '  issues: true   # beside', '  # after'),
    'features.issues',
    set(false),
    repo('features:', '  # above', '  issues: false   # beside', '  # after'),
  ],
  [
    'single quotes are kept',
    repo('repo:', "  description: 'old'"),
    'repo.description',
    set("it's new"),
    repo('repo:', "  description: 'it''s new'"),
  ],
  [
    'double quotes are kept',
    repo('repo:', '  description: "old"'),
    'repo.description',
    set('new'),
    repo('repo:', '  description: "new"'),
  ],
  [
    'a string that reads as another type is quoted',
    repo('repo:', '  description: old'),
    'repo.description',
    set('false'),
    repo('repo:', '  description: "false"'),
  ],
  [
    'unicode and quoted keys',
    repo('"repo":', '  "description": viejo'),
    'repo.description',
    set('año — 東京'),
    repo('"repo":', '  "description": año — 東京'),
  ],
  [
    'a block scalar becomes one line',
    repo('repo:', '  description: |', '    first', '  homepage: h'),
    'repo.description',
    set('a\nb'),
    repo('repo:', '  description: "a\\nb"', '  homepage: h'),
  ],
  [
    'CRLF is kept',
    'owner: a\r\nrepos:\r\n  x:\r\n    ensure_branches:\r\n      - a # first\r\n',
    'ensure_branches',
    add('b'),
    'owner: a\r\nrepos:\r\n  x:\r\n    ensure_branches:\r\n      - a # first\r\n      - b\r\n',
  ],
  [
    'no final newline stays so when adding',
    'owner: a\nrepos:\n  x:\n    features:\n      issues: true',
    'features.wiki',
    set(false),
    'owner: a\nrepos:\n  x:\n    features:\n      issues: true\n      wiki: false',
  ],
  [
    'no final newline stays so when removing',
    'owner: a\nrepos:\n  x:\n    features:\n      issues: true\n      wiki: false',
    'features.wiki',
    unset,
    'owner: a\nrepos:\n  x:\n    features:\n      issues: true',
  ],
  [
    'a byte order mark stays',
    '\uFEFFowner: a\nrepos:\n  x:\n    manage: true\n',
    'manage',
    set(false),
    '\uFEFFowner: a\nrepos:\n  x:\n    manage: false\n',
  ],
  [
    'four spaces and a list indented under its key',
    file(
      'repos:',
      '    x:',
      '        labels:',
      '            - name: bug',
      '              color: a',
    ),
    'labels[new]',
    set({ color: 'b' }),
    file(
      'repos:',
      '    x:',
      '        labels:',
      '            - name: bug',
      '              color: a',
      '            - name: new',
      '              color: b',
    ),
  ],
  [
    'a list not indented under its key',
    repo('labels:', '- name: bug', '  color: a', 'manage: true'),
    'labels[new].color',
    set('b'),
    repo('labels:', '- name: bug', '  color: a', '- name: new', '  color: b', 'manage: true'),
  ],
  [
    'missing parents are created in block style',
    file('owner: a', '# the end'),
    'security.code_scanning.query_suite',
    set('extended'),
    file(
      'owner: a',
      'repos:',
      '  x:',
      '    security:',
      '      code_scanning:',
      '        query_suite: extended',
      '# the end',
    ),
  ],
  [
    'an empty block is filled',
    repo('labels:  # none yet', 'manage: true'),
    'labels[bug].color',
    set('ff0000'),
    repo('labels:  # none yet', '  - name: bug', '    color: ff0000', 'manage: true'),
  ],
  [
    'an explicit null is filled',
    repo('ensure_branches: null # c'),
    'ensure_branches',
    set(['a', 'true']),
    repo('ensure_branches: # c', '  - a', '  - "true"'),
  ],
  [
    'a block list replaced by an empty one',
    repo('ensure_branches:', '  - a', 'manage: true'),
    'ensure_branches',
    set([]),
    repo('ensure_branches: []', 'manage: true'),
  ],
  [
    'a flow collection stays flow when removing',
    file('repos:', '  x: { ensure_branches: [a, b], features: { issues: true } }'),
    'ensure_branches',
    remove('b'),
    file('repos:', '  x: { ensure_branches: [a], features: { issues: true } }'),
  ],
  [
    'a flow collection stays flow when adding',
    file('repos:', '  x: { ensure_branches: [], features: {} }'),
    'features.wiki',
    set(true),
    file('repos:', '  x: { ensure_branches: [], features: { wiki: true } }'),
  ],
  [
    'an emptied flow mapping stays',
    repo('features: { issues: true }'),
    'features.issues',
    unset,
    repo('features: {}'),
  ],
  [
    'a flow list over several lines keeps its comments',
    repo('ensure_branches: [', '  a, # c', '  b # d', '  ]'),
    'ensure_branches',
    add('c'),
    repo('ensure_branches: [', '  a, # c', '  b, # d', '  c', '  ]'),
  ],
  [
    'a JSON file stays JSON',
    file('{', '  "repos": {', '    "x": {', '      "manage": true', '    }', '  }', '}'),
    'features.wiki',
    set(true),
    file(
      '{',
      '  "repos": {',
      '    "x": {',
      '      "manage": true,',
      '      "features": { "wiki": true }',
      '    }',
      '  }',
      '}',
    ),
  ],
  [
    'an entry goes with its own comment and nothing above it',
    repo('labels:', '  - name: bug', '  # keep', '  - name: two # gone', '    color: a # gone'),
    'labels[TWO]',
    unset,
    repo('labels:', '  - name: bug', '  # keep'),
  ],
  [
    'an entry is replaced whole',
    repo('labels:', '  - name: bug', '    color: aaa'),
    'labels[bug]',
    set({ color: '000000' }),
    repo('labels:', '  - name: bug', '    color: "000000"'),
  ],
  [
    'the first key of an entry leaves the dash to the next',
    repo('labels:', '  - name: bug', '    color: aaa'),
    'labels[bug].name',
    unset,
    repo('labels:', '  - color: aaa'),
  ],
  [
    'the last entry leaves an empty list',
    repo('labels:', '  - name: bug'),
    'labels[bug]',
    unset,
    repo('labels: []'),
  ],
  [
    'the last item leaves an empty list',
    repo('ensure_branches:', '- a'),
    'ensure_branches',
    remove('a'),
    repo('ensure_branches: []'),
  ],
  [
    'emptied mappings go up to the repository, leaving the comments between',
    repo('# about', 'security:', '  # inner', '  code_scanning:', '    query_suite: default # q'),
    'security.code_scanning.query_suite',
    unset,
    file('owner: a', 'repos:', '  x: {}', '    # about', '      # inner'),
  ],
  [
    'emptied mappings stop at one that holds more',
    repo('security:', '  code_scanning:', '    query_suite: default', 'manage: true'),
    'security.code_scanning.query_suite',
    unset,
    repo('manage: true'),
  ],
  [
    'an emptied organization goes',
    file('owner: a', 'organization:', '  profile:', '    name: N', 'repos: {}'),
    'organization.profile.name',
    unset,
    file('owner: a', 'repos: {}'),
  ],
  [
    'an emptied document is written as an empty mapping',
    file('organization: # o', '  profile:', '    name: N'),
    'organization.profile.name',
    unset,
    file('{} # o'),
  ],
  [
    'a team stays declared',
    file('organization:', '  teams:', '    Core:', '      description: d'),
    'organization.teams.core.description',
    unset,
    file('organization:', '  teams:', '    Core: {}'),
  ],
  [
    'a variable of a free map',
    repo('properties:', '  tier: one'),
    'properties[cost center]',
    set('R&D'),
    repo('properties:', '  tier: one', '  cost center: R&D'),
  ],
];

for (const [name, before, key, operation, expected] of cases) {
  test(`editing: ${name}`, () => {
    const result = edit(before, key, operation);
    assert.ok(result.ok, result.ok ? '' : result.refusal.detail);
    assert.equal(result.text, expected);
    assert.deepEqual(edit(result.text, key, operation), { ok: true, text: expected });
  });
}

const commented: Array<[string, string, string, EditOperation, string]> = [
  [
    'a list keeps the comments of the items that stay, wherever they go',
    repo(
      'repo:',
      '  topics:',
      '    # one',
      '    - a # why a',
      '    # two',
      "    - 'b' # why b",
      '    - c # why c',
    ),
    'repo.topics',
    set(['b', 'd', 'c']),
    repo(
      'repo:',
      '  topics:',
      '    # one',
      '    # two',
      "    - 'b' # why b",
      '    - d',
      '    - c # why c',
    ),
  ],
  [
    'a mapping keeps the comments of the pairs that stay',
    repo(
      'features:',
      '  issues: true # keep',
      '  # about the wiki',
      '  wiki: true # gone',
      '  # about projects',
      '  projects: false # kept too',
    ),
    'features',
    set({ issues: true, wiki: false, projects: false }),
    repo(
      'features:',
      '  issues: true # keep',
      '  wiki: false',
      '  # about projects',
      '  projects: false # kept too',
    ),
  ],
  [
    'an entry of a list keeps the comments of its pairs that stay',
    repo(
      'rulesets:',
      '  - name: main # the name',
      '    # who',
      '    target: branch # kind',
      '    enforcement: active # on',
    ),
    'rulesets[main]',
    set({ name: 'main', target: 'branch', enforcement: 'disabled' }),
    repo(
      'rulesets:',
      '  - name: main # the name',
      '    # who',
      '    target: branch # kind',
      '    enforcement: disabled # on',
    ),
  ],
];

for (const [name, raw, key, operation, expected] of commented) {
  test(name, () => {
    assert.deepEqual(edit(raw, key, operation), { ok: true, text: expected });
    const crlf = (text: string): string => text.replaceAll('\n', '\r\n');
    assert.deepEqual(edit(crlf(raw), key, operation), { ok: true, text: crlf(expected) });
    assert.deepEqual(edit(raw.slice(0, -1), key, operation), {
      ok: true,
      text: expected.slice(0, -1),
    });
  });
}

test('an edit that says nothing new returns the text as it is', () => {
  const raw = repo('ensure_branches: [a]', "repo: { description: 'd' }");
  const operations: Array<[string, EditOperation]> = [
    ['ensure_branches', add('a')],
    ['ensure_branches', remove('z')],
    ['repo.description', set('d')],
    ['features.issues', unset],
    ['labels[bug]', unset],
  ];
  for (const [key, operation] of operations) {
    assert.deepEqual(edit(raw, key, operation), { ok: true, text: raw });
  }
});

const refusals: Array<[string, string, string, EditOperation, RefusalReason, number?]> = [
  ['a parse error', file('repos:', '  x: [a', 'b: 1'), 'manage', set(true), 'parse-error'],
  ['several documents', file('a: 1', '---', 'b: 2'), 'manage', set(true), 'several-documents'],
  [
    'an anchor on the way',
    repo('features: &f', '  issues: true'),
    'features.issues',
    set(false),
    'anchor',
    4,
  ],
  [
    'an alias on the way',
    file('a: &a', '  issues: true', 'repos:', '  x:', '    features: *a'),
    'features.issues',
    set(false),
    'alias',
    5,
  ],
  [
    'an anchor inside what is replaced',
    repo('ensure_branches:', '  - &first a'),
    'ensure_branches',
    set(['b']),
    'anchor',
    5,
  ],
  [
    'a merge key on the way',
    file('a: &a', '  manage: true', 'repos:', '  x:', '    <<: *a'),
    'manage',
    set(false),
    'merge-key',
    5,
  ],
  [
    'a parent that is not a collection',
    repo('features: yes'),
    'features.issues',
    set(true),
    'not-a-collection',
    4,
  ],
  [
    'a list that is not one',
    repo('ensure_branches: a'),
    'ensure_branches',
    add('b'),
    'not-a-collection',
    4,
  ],
  [
    'adding to a list of numbers',
    repo('repo:', '  topics: [1, 2]'),
    'repo.topics',
    add('3'),
    'unsupported-value',
  ],
  [
    'removing from a list of numbers',
    repo('repo:', '  topics: [1, 2]'),
    'repo.topics',
    remove('1'),
    'unsupported-value',
  ],
  [
    'adding a number to a list',
    repo('manage: true'),
    'repo.topics',
    { op: 'add', value: 3 },
    'unsupported-value',
  ],
  [
    'an entry named twice',
    repo('labels:', '  - name: a', '  - name: A'),
    'labels[a].color',
    set('b'),
    'ambiguous',
    5,
  ],
  [
    'an entry renamed by its value',
    repo('labels:', '  - name: a'),
    'labels[a]',
    set({ name: 'b' }),
    'name-mismatch',
  ],
  [
    'a value YAML cannot hold',
    repo('manage: true'),
    'manage',
    set(Number.NaN),
    'unsupported-value',
  ],
  [
    'a comment among the entries of a flow collection',
    repo('ensure_branches: [a, # c', '  b]'),
    'ensure_branches',
    remove('a'),
    'unsupported-layout',
  ],
  [
    'a comment before the entry that goes last in a flow collection',
    repo('ensure_branches: [a, # c', '  b]'),
    'ensure_branches',
    remove('b'),
    'unsupported-layout',
  ],
  [
    'a comment in a flow collection that would be emptied',
    repo('ensure_branches: [a # c', '  ]'),
    'ensure_branches',
    remove('a'),
    'unsupported-layout',
  ],
];

for (const [name, raw, key, operation, reason, line] of refusals) {
  test(`refused: ${name}`, () => {
    const result = edit(raw, key, operation);
    assert.ok(!result.ok, result.ok ? result.text : '');
    assert.equal(result.refusal.reason, reason);
    if (line !== undefined) assert.equal(result.refusal.line, line);
  });
}

test('an edit whose text would not mean the same is refused', () => {
  const result = edit(repo('manage: true'), 'properties.weight', set(-0));
  assert.ok(!result.ok);
  assert.equal(result.refusal.reason, 'unsafe');
});

test('add and remove compare names of accounts without case', () => {
  const held = file(
    'owner: a',
    'organization:',
    '  teams:',
    '    core:',
    '      membership:',
    '        members: [Ana, bo]',
  );
  const key = 'organization.teams[core].membership.members';
  assert.deepEqual(edit(held, key, add('ana')), { ok: true, text: held });
  const gone = edit(held, key, remove('BO'));
  assert.ok(gone.ok, gone.ok ? '' : gone.refusal.detail);
  assert.match(gone.text, /members: \[Ana\]/u);
});

test('add and remove compare branches exactly', () => {
  const held = repo('ensure_branches: [Dev]');
  assert.deepEqual(edit(held, 'ensure_branches', remove('dev')), { ok: true, text: held });
  const more = edit(held, 'ensure_branches', add('dev'));
  assert.ok(more.ok && more.text.includes('[Dev, dev]'));
});

test('a block scalar that keeps its final breaks is refused, not rewritten', () => {
  const held = repo('repo:', '  description: |+', '    first', '', '  homepage: h');
  const result = edit(held, 'repo.description', set('new'));
  assert.ok(!result.ok);
  assert.equal(result.refusal.reason, 'unsafe');
});

test('a key written with an explicit question mark is edited or refused, never damaged', () => {
  const held = repo('features:', '  ? issues', '  : true');
  const result = edit(held, 'features.issues', set(false));
  if (result.ok) assert.equal(parse(result.text).repos.x.features.issues, false);
  else assert.equal(result.refusal.reason, 'unsupported-layout');
});
