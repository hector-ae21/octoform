import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import type { Octokit } from '@octokit/rest';
import { readOrganizationPeople } from '../src/github/client.js';
import { MissingBodyError, RateLimitError } from '../src/transports/errors.js';
import {
  notInTheOrganization,
  peopleNamedBy,
  readInvitation,
  removalProblems,
} from '../src/core/members.js';
import type { OwnerScope } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

const scope: OwnerScope = {
  owner: 'acme',
  organization: {
    teams: {
      platform: { membership: { maintainers: ['ana'], members: ['luis'] } },
      design: { membership: { members: ['luis'] } },
      /** No membership block: names nobody, however many people are on it. */
      audit: { name: 'Audit' },
    },
    roles: { 'Security manager': { users: ['ana'], teams: ['platform'] } },
  },
  defaults: { access: { users: { nuria: 'read' } } },
  types: { 'npm-package': { access: { users: { marta: 'write' } } } },
  repos: {
    api: { access: { users: { luis: 'admin', gone: 'none', unmanaged: null } } },
  },
};

const now = new Date('2026-08-15T00:00:00Z');

test('every place a login is named is recorded, not just the first', () => {
  const named = peopleNamedBy(scope);

  assert.deepEqual(named.get('luis')?.sort(), [
    'organization.teams.design.membership.members',
    'organization.teams.platform.membership.members',
    'repos.api.access.users',
  ]);
  assert.deepEqual(named.get('ana')?.sort(), [
    'organization.roles.Security manager.users',
    'organization.teams.platform.membership.maintainers',
  ]);
});

test('every layer that can grant access is read, not only the repositories', () => {
  const named = peopleNamedBy(scope);

  assert.deepEqual(named.get('nuria'), ['defaults.access.users']);
  assert.deepEqual(named.get('marta'), ['types.npm-package.access.users']);
});

test('a team that names a role is not a person, and neither is a revocation', () => {
  const named = peopleNamedBy(scope);

  assert.equal(named.has('platform'), false);
  assert.equal(named.has('gone'), false);
  assert.equal(named.has('unmanaged'), false);
});

test('being an outside collaborator or already invited counts as known', () => {
  const named = peopleNamedBy(scope);
  const missing = notInTheOrganization(named, new Set(['ana', 'luis', 'nuria', 'marta']));

  assert.deepEqual(
    missing.map((person) => person.login),
    [],
  );
});

test('somebody the organisation has never heard of is reported with every path', () => {
  const named = peopleNamedBy(scope);
  const missing = notInTheOrganization(named, new Set(['ana', 'nuria', 'marta']));

  assert.equal(missing.length, 1);
  assert.equal(missing[0]?.login, 'luis');
  assert.equal(missing[0]?.named.length, 3);
});

test('an invitation carries its age in whole days', () => {
  const invitation = readInvitation(
    { login: 'ana', role: 'direct_member', created_at: '2026-08-01T12:00:00Z' },
    now,
  );

  assert.equal(invitation.waitingDays, 13);
  assert.equal(invitation.login, 'ana');
  assert.equal(invitation.email, null);
});

test('an invitation to an email address has no login to match against', () => {
  const invitation = readInvitation(
    { login: null, email: 'someone@example.test', created_at: '2026-08-15T00:00:00Z' },
    now,
  );

  assert.equal(invitation.login, null);
  assert.equal(invitation.email, 'someone@example.test');
  assert.equal(invitation.waitingDays, 0);
});

test('an unparseable or missing date is nought days rather than nonsense', () => {
  assert.equal(readInvitation({ login: 'ana' }, now).waitingDays, 0);
  assert.equal(readInvitation({ login: 'ana', created_at: 'not a date' }, now).waitingDays, 0);
});

test('a failed invitation keeps the reason GitHub recorded', () => {
  const invitation = readInvitation(
    {
      login: 'ana',
      created_at: '2026-08-01T00:00:00Z',
      failed_at: '2026-08-02T00:00:00Z',
      failed_reason: 'the email address bounced',
    },
    now,
  );

  assert.equal(invitation.failedReason, 'the email address bounced');
  assert.equal(invitation.failedAt, '2026-08-02T00:00:00Z');
});

test('an invitation that has not failed carries neither failure field', () => {
  const invitation = readInvitation({ login: 'ana', created_at: '2026-08-01T00:00:00Z' }, now);

  assert.equal('failedAt' in invitation, false);
  assert.equal('failedReason' in invitation, false);
});

test('a configuration that names nobody reports nobody missing', () => {
  assert.deepEqual(notInTheOrganization(peopleNamedBy({ owner: 'acme' }), new Set()), []);
});

test('the only owner cannot be removed, since nobody could administer what is left', () => {
  const problems = removalProblems('ana', ['ana']);

  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? '', /only owner/u);
});

test('an owner who is not the only one is not refused on that ground', () => {
  assert.deepEqual(removalProblems('ana', ['ana', 'luis']), []);
});

test('the account the run is authenticated as cannot remove itself', () => {
  const problems = removalProblems('octoform-bot', ['ana'], 'octoform-bot');

  assert.match(problems.join('; '), /could not put itself back/u);
});

test('both refusals can apply to the same person at once', () => {
  const problems = removalProblems('ana', ['ana'], 'ana');

  assert.equal(problems.length, 2);
});

test('removing somebody who is neither the last owner nor the caller is allowed', () => {
  assert.deepEqual(removalProblems('luis', ['ana', 'nuria'], 'ana'), []);
});

const invitee = 'nuria';

/** An organization with two owners, one member and one person who has not answered. */
const staffed = (over: Partial<FakeOwner> = {}): Fixture =>
  fixture('version: 1\nowners:\n  acme:\n', {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: {},
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
      admins: ['admin', 'ana'],
      members: ['luis'],
      invitations: [{ login: 'eva', role: 'direct_member', created_at: '2026-08-01T00:00:00Z' }],
      ...over,
    },
  });

const membershipWrites = [
  {
    action: 'invite',
    person: invitee,
    question: 'Do it?',
    yes: 'y\n',
    write: {
      method: 'POST',
      path: '/orgs/acme/invitations',
      body: { invitee_id: 500, role: 'direct_member' },
    },
  },
  {
    action: 'remove',
    person: 'luis',
    question: 'Type acme to confirm:',
    yes: 'acme\n',
    write: { method: 'DELETE', path: '/orgs/acme/memberships/luis' },
  },
  {
    action: 'convert',
    person: 'luis',
    question: 'Type acme to confirm:',
    yes: 'acme\n',
    write: { method: 'PUT', path: '/orgs/acme/outside_collaborators/luis' },
  },
];

describe('membership questions', { concurrency: true }, () => {
  for (const { action, person, question, yes, write } of membershipWrites) {
    const command = ['members', action, '--user', person];

    test(`members ${action} sends nothing until it is confirmed, then sends exactly its one request`, async () => {
      const run = await staffed().run(command, undefined, {
        answerWhenAsked: { question, reply: yes },
      });

      assert.equal(run.status, 0, run.stdout + run.stderr);
      assert.ok(run.sentBeforeAnswer, 'the question was not asked');
      assert.deepEqual(
        run.sentBeforeAnswer.filter((request) => request.method !== 'GET'),
        [],
      );
      assert.deepEqual(run.writes, [write]);
    });

    test(`members ${action} answered n writes nothing and exits 1`, async () => {
      const run = await staffed().run(command, undefined, {
        answerWhenAsked: { question, reply: 'n\n' },
      });

      assert.equal(run.status, 1, run.stdout + run.stderr);
      assert.ok(run.sentBeforeAnswer, 'the question was not asked');
      assert.deepEqual(run.writes, []);
    });
  }

  test('members remove of a person who only has a pending invitation says it withdraws the invitation and sends the request', async () => {
    const run = await staffed().run(['members', 'remove', '--user', 'eva'], 'acme\n');

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /Withdraw the invitation to eva\./u);
    assert.match(run.stdout, /Invitation withdrawn\./u);
    assert.deepEqual(run.writes, [{ method: 'DELETE', path: '/orgs/acme/memberships/eva' }]);
  });
});

for (const [action, what, write] of [
  ['remove', 'Removing "luis" from acme', 'DELETE /orgs/acme/memberships/luis'],
  ['convert', 'Converting "luis" of acme', 'PUT /orgs/acme/outside_collaborators/luis'],
] as const) {
  for (const spelling of [['members'], ['ops', 'members']]) {
    const command = [...spelling, action, '--user', 'luis'];

    test(`${command.join(' ')} --yes alone is refused and writes nothing`, async () => {
      const run = await staffed().run([...command, '--yes']);

      assert.equal(run.status, 4, run.stdout + run.stderr);
      assert.ok(run.stderr.includes(`${what} is destructive`), run.stderr);
      assert.deepEqual(run.writes, []);
    });

    test(`${command.join(' ')} beside --allow-destructive sends it, asking y/N without --yes`, async () => {
      for (const [extra, input] of [
        [['--yes'], undefined],
        [[], 'y\n'],
      ] as const) {
        const run = await staffed().run([...command, '--allow-destructive', ...extra], input);

        assert.equal(run.status, 0, run.stdout + run.stderr);
        assert.deepEqual(
          run.writes.map(({ method, path }) => `${method} ${path}`),
          [write],
        );
      }
    });
  }
}

for (const command of [
  ['members', 'invite'],
  ['members', 'remove'],
  ['members', 'convert'],
  ['ops', 'members', 'invite'],
  ['ops', 'members', 'remove'],
  ['ops', 'members', 'convert'],
  ['ops', 'members', 'withdraw'],
]) {
  test(`${command.join(' ')} with several owners and no --owner asks GitHub nothing`, async () => {
    const target = fixture('version: 1\nowners:\n  acme: {}\n  globex: {}\n', {});
    const run = await target.run([...command, '--user', 'luis', '--yes']);

    assert.equal(run.status, 2, run.stdout + run.stderr);
    assert.ok(run.stderr.includes(`${command.join(' ')} acts on one account`), run.stderr);
    assert.deepEqual(run.requests, []);
  });
}

const named = `version: 1
owners:
  acme:
    organization:
      teams:
        platform:
          membership: { members: [luis, marta] }
    defaults:
      access: { users: { nuria: read } }
`;

const report = (over: Partial<FakeOwner>): Fixture => {
  const target = staffed(over);
  writeFileSync(join(target.dir, 'octoform.yml'), named, 'utf8');
  return target;
};

test('inspect members prints owners, members, outside collaborators, waiting invitations, the configured people who are not in the organization and who has no two-factor authentication', async () => {
  const run = await report({
    outsideCollaborators: ['nuria'],
    withoutTwoFactor: ['luis'],
  }).run(['inspect', 'members']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /^Organization: acme$/mu);
  assert.match(run.stdout, /^ {2}owners: admin, ana$/mu);
  assert.match(run.stdout, /^ {2}members: luis$/mu);
  assert.match(run.stdout, /^ {2}outside collaborators: nuria$/mu);
  assert.match(run.stdout, /^ {2}without two-factor authentication: luis$/mu);
  assert.match(
    run.stdout,
    /^ {2}invited and waiting:\r?\n {4}eva as direct_member, \d+ day\(s\)$/mu,
  );
  assert.match(
    run.stdout,
    /^ {2}named by the configuration but not in the organization:\r?\n {4}marta: organization\.teams\.platform\.membership\.members$/mu,
  );
  assert.deepEqual(run.writes, []);
});

test('inspect members says that the two-factor list is not visible to this token when GitHub refuses it', async () => {
  const run = await report({ twoFactorHidden: true }).run(['inspect', 'members']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /^ {2}without two-factor authentication: not visible to this token$/mu);
});

test('an invitation that gets no answer may have taken effect', async () => {
  const target = staffed();
  target.edit((state) => {
    state.failures = { 'POST /orgs/acme/invitations': 502 };
  });
  const run = await target.run(['members', 'invite', '--user', invitee, '--yes']);

  assert.equal(run.status, 5, run.stdout + run.stderr);
  assert.match(run.stderr, /may have taken effect and was not sent again/u);
  assert.equal(run.writes.length, 1);
});

/** An Octokit whose two-factor listing fails with `failure` and lists nobody otherwise. */
const twoFactorFails = (failure: unknown): Octokit =>
  ({
    paginate: async (_route: string, params: { filter?: string }) => {
      if (params.filter === '2fa_disabled') throw failure;
      return [];
    },
  }) as unknown as Octokit;

const answered = (status: number, message: string): Error =>
  Object.assign(new Error(message), { status, response: { data: { message } } });

for (const [name, failure] of [
  ['a 403', answered(403, 'Only owners can use this filter.')],
  [
    'the 422 that says only owners can filter',
    Object.assign(new Error('Validation Failed: {"message":"Only owners can use this filter."}'), {
      status: 422,
      response: { data: { message: 'Validation Failed' } },
    }),
  ],
] as const) {
  test(`${name} leaves the two-factor list out`, async () => {
    const people = await readOrganizationPeople(twoFactorFails(failure), 'acme');
    assert.equal('withoutTwoFactor' in people, false);
  });
}

for (const [name, failure] of [
  ['a server error', answered(502, 'Server Error')],
  ['a network failure', new TypeError('fetch failed')],
  ['a missing body', new MissingBodyError('GET', '/orgs/acme/members')],
  ['a spent rate limit', new RateLimitError(403, 0)],
  ['a rate limit', answered(403, 'You have exceeded a secondary rate limit.')],
  ['another validation failure', answered(422, 'Validation Failed')],
] as const) {
  test(`${name} on the two-factor list fails the read`, async () => {
    await assert.rejects(
      readOrganizationPeople(twoFactorFails(failure), 'acme'),
      (error) => error === failure,
    );
  });
}
