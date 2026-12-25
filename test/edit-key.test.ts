import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEditKey } from '../src/config/edit/key.js';
import { publicKeyLine } from './support/public-keys.js';

const names = (key: string, repository?: string): string[] =>
  parseEditKey(key, repository).steps.map((step) => `${step.kind}:${step.name}`);

test('a repository key starts at the entry of the repository', () => {
  assert.deepEqual(names('features.issues', 'thing'), [
    'key:repos',
    'key:thing',
    'key:features',
    'key:issues',
  ]);
  assert.equal(parseEditKey('features.issues', 'thing').keep, 2);
  assert.equal(parseEditKey('type', 'thing').steps.length, 3);
});

test('brackets take a name as it is, and a list is addressed by the name of an entry', () => {
  assert.deepEqual(names('labels[good first issue].color', 'thing').slice(2), [
    'key:labels',
    'entry:good first issue',
    'key:color',
  ]);
  assert.deepEqual(names('labels.bug', 'thing').slice(2), ['key:labels', 'entry:bug']);
  assert.deepEqual(names('environments[a.b].variables[X]', 'thing').slice(2), [
    'key:environments',
    'entry:a.b',
    'key:variables',
    'key:X',
  ]);
  assert.equal(parseEditKey('labels[bug].color', 'thing').keep, 4);
});

test('an organization key takes no repository and keeps the names on its way', () => {
  const key = parseEditKey('organization.teams.core.membership.members');
  assert.deepEqual(
    key.steps.map((step) => step.name),
    ['organization', 'teams', 'core', 'membership', 'members'],
  );
  assert.equal(key.keep, 3);
  assert.equal(key.shape.kind, 'scalar-list');
  assert.equal(parseEditKey('organization.teams.core').keep, 0);
});

test('a deploy key can be named by its public key line', () => {
  const key = parseEditKey(`deploy_keys[${publicKeyLine('ssh-ed25519', 1)}].title`, 'thing');
  assert.equal(key.steps[3]?.kind, 'entry');
});

test('a key that declares nothing is refused with a suggestion', () => {
  assert.throws(() => parseEditKey('featurs.issues', 'thing'), {
    code: 'config.unknown-key',
    message: /Did you mean "features"\?/,
  });
  assert.throws(() => parseEditKey('features.issue', 'thing'), /Did you mean "issues"\?/);
  assert.throws(() => parseEditKey('features.issues.more', 'thing'), /no key under "issues"/);
  assert.throws(() => parseEditKey('rulesets[a].bypass[b]', 'thing'), /have no name/);
});

test('a malformed key, or one with the wrong repository, is refused', () => {
  for (const key of ['', '.', 'a..b', 'a.', 'labels[', 'labels[]', 'labels[a]b]', 'labels[a]x']) {
    assert.throws(() => parseEditKey(key, 'thing'), /is not a key/, key);
  }
  assert.throws(() => parseEditKey('features.issues'), /needs one/);
  assert.throws(() => parseEditKey('organization.profile.name', 'thing'), /takes no repository/);
  assert.throws(() => parseEditKey('organization'), /needs a key under it/);
});

test('a long malformed key is refused', () => {
  assert.throws(() => parseEditKey('['.repeat(100_000), 'thing'), /is not a key/);
});
