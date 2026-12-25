/** Names GitHub treats without case, wherever two of them are compared. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { removeMember } from '../src/operations/members.js';
import { ConfigError, isExcluded, loadConfig, resolvePolicy } from '../src/config/resolve.js';
import { narrowToQualifiedRepo, selectOwners } from '../src/config/selectors.js';
import { UNREADABLE } from '../src/config/sentinels.js';
import { notInTheOrganization, peopleNamedBy, removalProblems } from '../src/core/members.js';
import { movedTo } from '../src/core/names.js';
import { planOrganization } from '../src/core/organization.js';
import { planRepo } from '../src/core/plan.js';
import { holderProblems } from '../src/resources/roles/model.js';
import { membershipProblems } from '../src/resources/teams/model.js';
import type {
  OrganizationState,
  PlanOptions,
  PolicySet,
  RepoDetail,
  RepoStructure,
} from '../src/types/index.js';

const OPTIONS: PlanOptions = {
  ownerKind: 'org',
  rulesetCapability: {
    status: 'supported',
    reason: 'test',
    source: 'resource-state',
    observedAt: '2026-01-01T00:00:00Z',
  },
};

function load(text: string) {
  const path = join(mkdtempSync(join(tmpdir(), 'octoform-names-')), 'octoform.yml');
  writeFileSync(path, text, 'utf8');
  return loadConfig(path);
}

function observed(structure: RepoStructure): RepoDetail {
  return {
    name: 'Thing',
    visibility: 'public',
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
    settings: { 'repo.name': 'Thing' },
    structure,
  };
}

function planned(policy: PolicySet, structure: RepoStructure, actor?: string) {
  return planRepo('acme', observed(structure), policy, {
    ...OPTIONS,
    ...(actor === undefined ? {} : { actor }),
  });
}

test('the guards recognise the account they run as in any case', () => {
  assert.deepEqual(removalProblems('Ana', ['ana', 'bob']), []);
  assert.match(removalProblems('Ana', ['ana'], 'bob').join(), /only owner/);
  assert.match(removalProblems('Ana', [], 'ana').join(), /authenticated as/);
  assert.deepEqual(membershipProblems({ authoritative: true, members: ['Ana'] }, 'ana'), []);
  assert.match(
    membershipProblems({ members: ['Ana'], maintainers: ['ana'] })
      .map((problem) => problem.blocked)
      .join(),
    /both/,
  );
  assert.deepEqual(holderProblems({ authoritative: true, users: ['Ana'] }, 'ana'), []);
});

test('revoking the own admin grant is blocked in any case', () => {
  const [change] = planned(
    { access: { users: { ana: 'none' } } },
    { collaborators: { Ana: 'admin' }, invitations: {} },
    'ANA',
  );
  assert.match(change?.blocked ?? '', /authenticated as/);
  assert.equal(change?.key, 'access.users.Ana');
});

test('lowering the own admin access is blocked like removing it', () => {
  const [change] = planned(
    { access: { users: { ana: 'write' } } },
    { collaborators: { ana: 'admin' }, invitations: {} },
    'Ana',
  );
  assert.match(change?.blocked ?? '', /authenticated as/);
});

test('an unknown actor blocks removing or lowering admin access', () => {
  for (const level of ['none', 'write']) {
    const [change] = planned(
      { access: { users: { ana: level } } },
      { collaborators: { ana: 'admin' }, invitations: {} },
    );
    assert.match(change?.blocked ?? '', /account this run is authenticated as is unknown/);
  }
});

test('an unknown actor blocks authoritative removals only', () => {
  const state: OrganizationState = {
    teams: {
      core: {
        id: 1,
        slug: 'core',
        name: 'core',
        description: null,
        privacy: 'closed',
        notifications: true,
        parent: null,
        members: { active: { ana: 'maintainer', bob: 'member' }, pending: {} },
      },
    },
    roles: { Boss: { id: 2, name: 'Boss', source: 'Organization', users: ['bob'], teams: [] } },
  };
  const changes = planOrganization('acme', 'org', state, {
    teams: { core: { membership: { authoritative: true, members: ['ana', 'cleo'] } } },
    roles: { Boss: { authoritative: true, users: ['ana'] } },
  });
  const blocked = changes.filter((change) => change.blocked).map((change) => change.key);
  assert.deepEqual(blocked.sort(), [
    'organization.membership.core.ana',
    'organization.membership.core.bob',
    'organization.roles.Boss.users.bob',
  ]);
});

test('an unknown actor blocks an authoritative role from detaching teams', () => {
  const state: OrganizationState = {
    teams: {},
    roles: { Boss: { id: 2, name: 'Boss', source: 'Organization', users: [], teams: ['core'] } },
  };
  const changes = planOrganization('acme', 'org', state, {
    roles: { Boss: { authoritative: true, users: ['ana'] } },
  });
  const detach = changes.find((change) => change.key === 'organization.roles.Boss.teams.core');

  assert.match(String(detach?.blocked), /account this run is authenticated as is unknown/u);
});

test('members, roles, teams and parents match what GitHub holds in any case', () => {
  const team = {
    id: 1,
    slug: 'core',
    name: 'core',
    description: null,
    privacy: 'closed' as const,
    notifications: true,
    parent: null,
  };
  const state: OrganizationState = {
    teams: {
      core: { ...team, members: { active: { ana: 'member' }, pending: { bob: 'member' } } },
      sub: { ...team, id: 2, slug: 'sub', name: 'sub', parent: 'core' },
    },
    roles: {
      Boss: { id: 2, name: 'Boss', source: 'Organization', users: ['ana'], teams: ['core'] },
    },
  };
  const changes = planOrganization(
    'acme',
    'org',
    state,
    {
      teams: {
        Core: { name: 'core', membership: { authoritative: true, members: ['Ana', 'BOB'] } },
        Sub: { name: 'sub', parent: 'CORE' },
      },
      roles: { Boss: { authoritative: true, users: ['Ana'], teams: ['Core'] } },
    },
    'Ana',
  );
  assert.deepEqual(changes, []);
});

test('access, reviewers and a repository name match in any case', () => {
  assert.deepEqual(
    planned(
      {
        repo: { name: 'thing' },
        access: { users: { ANA: 'write', Bob: 'read' }, teams: { Core: 'write' } },
        environments: [{ name: 'npm', reviewers: ['ANA'] }],
      },
      {
        collaborators: { ana: 'write' },
        invitations: { bob: { id: 1, level: 'read' } },
        teamAccess: { core: 'write' },
        environments: [{ name: 'npm', reviewers: ['ana'] }],
      },
    ),
    [],
  );
});

test('a level that could not be read blocks rather than reading as no access', () => {
  const changes = planned(
    { access: { users: { ana: 'none' }, teams: { core: 'write' } } },
    { collaborators: { ana: UNREADABLE }, invitations: {}, teamAccess: { core: UNREADABLE } },
  );
  assert.equal(changes.length, 2);
  for (const change of changes) assert.match(change.blocked ?? '', /could not (be )?read/);
});

test('configured names, exclusions and selectors ignore case', () => {
  const config = load(`
version: 1
owners:
  Acme:
    exclude: { repos: [Skipped] }
    defaults: { access: { users: { Ana: write } } }
    repos:
      Thing: { access: { users: { ana: read } } }
`);
  const [scope] = selectOwners(config, ['ACME']);
  assert.ok(scope);
  assert.equal(isExcluded(scope, 'skipped'), true);
  const policy = resolvePolicy(scope, observed({}));
  assert.deepEqual(policy.access?.users, { ana: 'read' });
  assert.equal(
    narrowToQualifiedRepo(config, config.owners, { owner: 'acme', name: 'x' }, false).length,
    1,
  );
});

for (const [map, body] of [
  ['owners', 'owners:\n  Ana: {}\n  ana: {}\n'],
  ['repos', 'owner: acme\nrepos:\n  Ana: {}\n  ana: {}\n'],
  ['organization teams', 'owner: acme\norganization:\n  teams:\n    Ana: {}\n    ana: {}\n'],
  ['access users', 'owner: acme\ndefaults:\n  access:\n    users: { Ana: read, ana: none }\n'],
  ['access teams', 'owner: acme\ndefaults:\n  access:\n    teams: { Ana: read, ana: none }\n'],
] as const) {
  test(`two ${map} keys differing only in case are refused`, () => {
    assert.throws(
      () => load(`version: 1\n${body}`),
      (error: Error) =>
        error instanceof ConfigError && /"Ana"/.test(error.message) && /"ana"/.test(error.message),
    );
  });
}

test('people named twice in different cases are one person', () => {
  const [scope] = load(`
version: 1
owner: acme
organization:
  teams:
    core: { membership: { members: [Ana] } }
  roles:
    Boss: { users: [ana] }
`).owners;
  assert.ok(scope);
  assert.equal(peopleNamedBy(scope).size, 1);
  assert.deepEqual(notInTheOrganization(peopleNamedBy(scope), new Set(['ANA'])), []);
});

function membersOctokit(logins: Record<string, string[]>) {
  const writes: string[] = [];
  const octokit = {
    paginate: async (route: string, params: { role?: string; filter?: string }) =>
      route === 'GET /orgs/{org}/members' && !params.filter
        ? (logins[params.role ?? ''] ?? []).map((login) => ({ login }))
        : [],
    request: async (_route: string, params: { username?: string }) => {
      writes.push(params.username ?? '');
      return { data: {} };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return { octokit, writes };
}

test('members remove asks for the login as GitHub spells it', async () => {
  const { octokit, writes } = membersOctokit({ member: ['ana'] });
  const status = await removeMember(octokit, { owner: 'acme' }, 'ANA', {
    yes: true,
    allowDestructive: true,
    actor: 'boss',
  });
  assert.equal(status, 0);
  assert.deepEqual(writes, ['ana']);
});

test('members remove refuses an owner when the actor is unknown', async () => {
  const { octokit, writes } = membersOctokit({ admin: ['ana', 'bob'] });
  assert.equal(await removeMember(octokit, { owner: 'acme' }, 'ana', { yes: true }), 4);
  assert.deepEqual(writes, []);
});

test('an answer under another name says where the repository is now', () => {
  assert.equal(movedTo({ full_name: 'globex/thing' }, 'acme', 'thing'), 'globex/thing');
  assert.equal(movedTo({ owner: { login: 'acme' }, name: 'other' }, 'acme', 'thing'), 'acme/other');
  assert.equal(movedTo({ full_name: 'Acme/Thing' }, 'acme', 'thing'), undefined);
  assert.equal(movedTo({ owner: { login: 'acme' } }, 'acme', 'thing'), undefined);
});
