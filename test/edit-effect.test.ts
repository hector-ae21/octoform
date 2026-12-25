import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { checkEffect } from '../src/config/edit/effect.js';
import { parseEditKey } from '../src/config/edit/key.js';
import { locateEdit } from '../src/config/edit/locate.js';
import { editYaml } from '../src/config/edit/text.js';
import { loadConfig, loadConfigWithOverrides } from '../src/config/resolve.js';
import type { EditOperation, EffectProblem, RepoState } from '../src/types/index.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-effect-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let counter = 0;

function write(name: string, lines: string[]): string {
  const path = join(dir, name);
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8');
  return path;
}

/** Locate, edit in memory, load and judge, as a command would. */
function effect(
  lines: string[],
  key: string,
  edit: EditOperation,
  options: { base?: string[]; repo?: RepoState } = {},
): EffectProblem | undefined {
  const id = counter++;
  const imports = options.base ? [`base-${id}.yml`] : [];
  if (options.base) write(`base-${id}.yml`, options.base);
  const main = write(`main-${id}.yml`, [`imports: [${imports.join()}]`, ...lines]);
  const parsed = parseEditKey(key, key.startsWith('organization') ? undefined : 'x');
  const found = locateEdit(main, 'a', parsed);
  assert.ok(found.ok);
  const { file, steps, keep, overriding } = found.target;
  const edited = editYaml(readFileSync(file, 'utf8'), steps, edit, { keep });
  assert.ok(edited.ok, edited.ok ? '' : edited.refusal.detail);
  const [before] = loadConfig(main).owners;
  const [next] = loadConfigWithOverrides(main, new Map([[file, edited.text]])).config.owners;
  assert.ok(before && next);
  return checkEffect({
    before,
    after: next,
    key: parsed,
    edit,
    ...(options.repo ? { repo: options.repo } : {}),
    ...(overriding === undefined ? {} : { overriding }),
  });
}

const set = (value: unknown): EditOperation => ({ op: 'set', value });

const inherited = [
  'owner: a',
  'defaults:',
  '  labels:',
  '    - name: bug',
  '      color: aaaaaa',
  '  ensure_branches: [main]',
  'types:',
  '  lib:',
  '    labels:',
  '      - name: lib',
  '  service: {}',
  'repos:',
  '  y:',
  '    manage: true',
];

test('a value of one repository means what it says', () => {
  assert.equal(effect(inherited, 'features.issues', set(false)), undefined);
  assert.equal(effect(inherited, 'type', set('lib')), undefined);
  assert.equal(effect(inherited, 'manage', set(false)), undefined);
  assert.equal(effect(inherited, 'ensure_branches', set(['dev'])), undefined);
  assert.equal(effect(inherited, 'security', set({ secret_scanning: true })), undefined);
});

test('an inherited list that an entry or an addition would hide is named', () => {
  const hidden = { reason: 'hides-inherited', from: 'defaults' };
  assert.deepEqual(effect(inherited, 'labels[new].color', set('ff0000')), hidden);
  assert.deepEqual(effect(inherited, 'labels[bug].color', set('ff0000')), hidden);
  assert.deepEqual(effect(inherited, 'ensure_branches', { op: 'add', value: 'dev' }), hidden);
  const typed = ['owner: a', ...inherited.slice(1), '  x:', '    type: lib'];
  assert.deepEqual(effect(typed, 'labels[new].color', set('ff0000')), {
    reason: 'hides-inherited',
    from: 'types.lib',
  });
});

test('the type of the repository as GitHub reports it picks the inherited list', () => {
  const repo: RepoState = {
    name: 'x',
    type: 'lib',
    visibility: 'public',
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
  };
  assert.deepEqual(effect(inherited, 'labels[new].color', set('ff0000'), { repo }), {
    reason: 'hides-inherited',
    from: 'types.lib',
  });
});

test('entries of a list the repository declares itself are edited', () => {
  const own = [...inherited, '  x:', '    labels:', '      - name: one', '        color: bbbbbb'];
  assert.equal(effect(own, 'labels[two].color', set('ff0000')), undefined);
  assert.equal(effect(own, 'labels[one].color', set('ff0000')), undefined);
  assert.equal(effect(own, 'labels[one]', { op: 'unset' }), undefined);
});

test('unset leaves a wider layer to decide', () => {
  const lines = ['owner: a', 'defaults:', '  manage: true', 'repos:', '  x:', '    manage: false'];
  assert.equal(effect(lines, 'manage', { op: 'unset' }), undefined);
});

test('a later file that replaces the list is named', () => {
  const base = ['repos:', '  x:', '    labels:', '      - name: bug'];
  const lines = ['owner: a', 'repos:', '  x:', '    labels: []'];
  const problem = effect(lines, 'labels[bug].color', set('ff0000'), { base });
  assert.equal(problem?.reason, 'overridden');
});

test('removing what the file does not hold is not applied', () => {
  const lines = ['owner: a', 'defaults:', '  ensure_branches: [main]'];
  const problem = effect(lines, 'ensure_branches', { op: 'remove', value: 'main' });
  assert.ok(problem);
});

test('an organization key changes only itself', () => {
  const lines = [
    'owner: a',
    'organization:',
    '  teams:',
    '    core:',
    '      membership:',
    '        members: [one]',
  ];
  const members = 'organization.teams.core.membership.members';
  assert.equal(effect(lines, members, { op: 'add', value: 'two' }), undefined);
  assert.equal(effect(lines, 'organization.teams.new.description', set('d')), undefined);
});

test('a list of the shared organization that an owner would hide is refused', () => {
  const lines = [
    'version: 1',
    'organization:',
    '  teams:',
    '    core:',
    '      membership:',
    '        members: [one]',
    'owners:',
    '  a: {}',
  ];
  const members = 'organization.teams.core.membership.members';
  assert.deepEqual(effect(lines, members, { op: 'add', value: 'two' }), {
    reason: 'hides-inherited',
    from: 'organization',
  });
});

test('a change outside the edited key is reported', () => {
  const [before] = loadConfig(write('one.yml', ['owner: a', 'repos:', '  y: {}'])).owners;
  const [other] = loadConfig(
    write('two.yml', ['owner: a', 'repos:', '  y:', '    manage: false']),
  ).owners;
  assert.ok(before && other);
  const key = parseEditKey('manage', 'x');
  assert.deepEqual(checkEffect({ before, after: other, key, edit: set(false) }), {
    reason: 'changes-other',
    where: 'repos.y',
  });
});

test('an entry of an organization list means what it says, or is named', () => {
  const lines = [
    'owner: a',
    'organization:',
    '  webhooks:',
    '    - url: https://hook.example.com/',
    '      events: [push]',
  ];
  const key = 'organization.webhooks[https://hook.example.com/].active';
  assert.equal(effect(lines, key, set(false)), undefined);
  assert.equal(
    effect(lines, 'organization.webhooks[https://hook.example.com/]', { op: 'unset' }),
    undefined,
  );
  const imported = effect(['owner: a'], key, set(false), {
    base: lines.slice(1),
  });
  assert.equal(imported, undefined);
});

test('add and remove are judged without case where GitHub ignores it', () => {
  const lines = [
    'owner: a',
    'organization:',
    '  teams:',
    '    core:',
    '      membership:',
    '        members: [Ana, bo]',
  ];
  const key = 'organization.teams[core].membership.members';
  assert.equal(effect(lines, key, { op: 'remove', value: 'BO' }), undefined);
  assert.equal(effect(lines, key, { op: 'add', value: 'ANA' }), undefined);
});

/** The judgement of one edit of repository `x`, between two configurations of owner `a`. */
function judged(
  before: string[],
  next: string[],
  key: string,
  edit: EditOperation,
): EffectProblem | undefined {
  const id = counter++;
  const load = (name: string, lines: string[]) =>
    loadConfig(write(`${name}-${id}.yml`, ['owner: a', ...lines])).owners[0];
  const [was, is] = [load('was', before), load('is', next)];
  assert.ok(was && is);
  return checkEffect({ before: was, after: is, key: parseEditKey(key, 'x'), edit });
}

for (const [where, lines] of [
  ['defaults', ['defaults: { features: { wiki: true } }']],
  ['types', ['types: { lib: {} }']],
  ['classify', ['classify: { property: kind }']],
  ['audit', ['audit: { require_type: true }']],
  ['exclude', ['exclude: { repos: [z] }']],
  ['organization', ['organization: { teams: { core: {} } }']],
  ['repos.y', ['  y: { manage: false }']],
] as const) {
  test(`an edit of a repository that also changes ${where} is reported`, () => {
    const repos = ['repos:', '  x: {}'];
    const edited = ['repos:', '  x: { manage: false }'];
    const next = [...edited, ...lines];
    assert.deepEqual(judged(repos, next, 'manage', set(false)), {
      reason: 'changes-other',
      where,
    });
  });
}

test('a value the merged files hold only in part is not applied', () => {
  const none = ['repos:', '  x: {}'];
  assert.deepEqual(
    judged(
      none,
      ['repos:', '  x: { security: { secret_scanning: true } }'],
      'security',
      set({ secret_scanning: true, secret_scanning_push_protection: true }),
    ),
    { reason: 'not-applied' },
  );
  for (const held of ['[dev]', '[dev, other]']) {
    assert.deepEqual(
      judged(
        none,
        ['repos:', `  x: { ensure_branches: ${held} }`],
        'ensure_branches',
        set(['dev', 'main']),
      ),
      { reason: 'not-applied' },
    );
  }
});
