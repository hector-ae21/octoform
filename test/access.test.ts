import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canonicalLevel,
  grantLevel,
  invitationLevel,
  isBuiltIn,
  readLevel,
  sameLevel,
} from '../src/resources/access/levels.js';
import { fixture } from './support/cli-harness.js';

test('the two names GitHub has for the same level collapse to one', () => {
  assert.equal(canonicalLevel('pull'), 'read');
  assert.equal(canonicalLevel('push'), 'write');
  assert.equal(canonicalLevel('read'), 'read');
  assert.equal(canonicalLevel('write'), 'write');
  assert.equal(canonicalLevel('ADMIN'), 'admin', 'and case is not a difference either');
});

test('each endpoint is spoken to in the vocabulary it documents', () => {
  assert.equal(grantLevel('read'), 'pull', 'the grant endpoints say pull');
  assert.equal(grantLevel('write'), 'push');
  assert.equal(invitationLevel('pull'), 'read', 'invitations say read');
  assert.equal(invitationLevel('push'), 'write');
  assert.equal(grantLevel('maintain'), 'maintain', 'the other three agree with themselves');
});

test('a name GitHub does not build in is a custom role, and passes through', () => {
  assert.equal(isBuiltIn('write'), true);
  assert.equal(isBuiltIn('security-reviewer'), false);
  assert.equal(canonicalLevel('security-reviewer'), 'security-reviewer');
  assert.equal(grantLevel('security-reviewer'), 'security-reviewer');
});

test('a held level is read from the role name, and from the booleans when there is none', () => {
  assert.equal(readLevel('push', undefined), 'write');
  assert.equal(readLevel('custom-role', { pull: true, push: true }), 'custom-role');
  assert.equal(
    readLevel(undefined, { pull: true, triage: true, push: true, maintain: false, admin: false }),
    'write',
    'the strongest flag that is true wins',
  );
  assert.equal(readLevel(undefined, { pull: true }), 'read');
  assert.equal(readLevel(undefined, undefined), undefined, 'and nothing at all stays unknown');
});

test('holding nothing matches only an explicit revocation', () => {
  assert.equal(sameLevel(undefined, 'none'), true);
  assert.equal(sameLevel(undefined, 'read'), false);
  assert.equal(sameLevel('write', 'push'), true, 'however it was spelled');
  assert.equal(sameLevel('write', 'none'), false);
});

function invited(permission: string, extra: Record<string, number> = {}) {
  const held = fixture(
    `owner: acme\nrepos:\n  alpha:\n    access:\n      users:\n        alice: ${permission}\n`,
    {
      acme: {
        id: 1,
        kind: 'org',
        settings: {},
        properties: {},
        rulesets: [],
        roles: [],
        teams: {},
        outsiders: ['alice'],
        repos: {
          alpha: {
            settings: {},
            properties: {},
            rulesets: [],
            teams: {},
            collaborators: {},
            invitations: [{ id: 5, login: 'alice', permissions: 'write', expired: true }],
          },
        },
      },
    },
  );
  held.edit((state) => Object.assign(state.failures, extra));
  return held;
}

const INVITATION = '/repos/acme/alpha/invitations/5';
const COLLABORATOR = '/repos/acme/alpha/collaborators/alice';
const sent = (run: { writes: Array<{ method: string; path: string }> }): string[] =>
  run.writes.map((request) => `${request.method} ${request.path}`);

test('an expired invitation is replaced, and the next plan has nothing to do', async () => {
  const held = invited('write');
  const run = await held.run(['apply', '--yes']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /expired invitation/u);
  assert.deepEqual(sent(run), [`DELETE ${INVITATION}`, `PUT ${COLLABORATOR}`]);
  const again = await held.run(['apply', '--yes']);
  assert.deepEqual(again.writes, []);
});

test('an expired invitation already gone does not stop the new one', async () => {
  const run = await invited('read', { [`DELETE ${INVITATION}`]: 404 }).run(['apply', '--yes']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.deepEqual(sent(run), [`DELETE ${INVITATION}`, `PUT ${COLLABORATOR}`]);
});

test('an expired invitation that cannot be deleted fails the grant', async () => {
  const run = await invited('write', { [`DELETE ${INVITATION}`]: 500 }).run(['apply', '--yes']);

  assert.notEqual(run.status, 0);
  assert.deepEqual(sent(run), [`DELETE ${INVITATION}`]);
});

test('there is nothing to revoke from an expired invitation', async () => {
  const run = await invited('none').run(['apply', '--yes']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.deepEqual(run.writes, []);
});
