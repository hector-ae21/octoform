/** The `edit` commands of resources, run against real files and a fake GitHub. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { EDIT_COMMANDS } from '../src/commands/edit-resources.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

const RULESET = {
  enforcement: 'active',
  block_deletion: true,
  target_branches: ['~DEFAULT_BRANCH'],
};

const CONFIG = `owner: acme
# kept
organization:
  teams:
    core:
      name: Core
      privacy: closed
      membership:
        authoritative: true
        maintainers: [admin]
        members: [bob]
  roles:
    auditor:
      authoritative: true
      users: [bob, admin]
  properties:
    tier:
      value_type: single_select
      allowed_values: [gold, silver]
`;

function repository(extra: Partial<FakeRepository> = {}): FakeRepository {
  return {
    settings: { has_wiki: true, private: true, visibility: 'private' },
    properties: {},
    rulesets: [],
    collaborators: {},
    teams: {},
    ...extra,
  };
}

function organization(extra: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: { alpha: repository(), beta: repository() },
    properties: {
      tier: {
        property_name: 'tier',
        value_type: 'single_select',
        allowed_values: ['gold', 'silver'],
      },
    },
    rulesets: [],
    teams: {
      core: {
        id: 21,
        name: 'Core',
        privacy: 'closed',
        members: { bob: 'member', admin: 'maintainer' },
      },
    },
    roles: [{ id: 7, name: 'auditor', users: ['bob', 'admin'], teams: [] }],
    members: ['alice', 'bob'],
    ...extra,
  };
}

function one(config = CONFIG, owner: FakeOwner = organization()): Fixture {
  return fixture(config, { acme: owner });
}

const read = (held: Fixture, file = 'octoform.yml'): string =>
  readFileSync(join(held.dir, file), 'utf8');

const write = (held: Fixture, file: string, content: unknown): void =>
  writeFileSync(
    join(held.dir, file),
    typeof content === 'string' ? content : JSON.stringify(content),
    'utf8',
  );

const sent = (run: CliRun): Array<[string, string, unknown]> =>
  run.writes.map(({ method, path, body }) => [method, path, body]);

const UNATTENDED = ['--yes', '--allow-destructive'];

async function applied(held: Fixture, args: string[]): Promise<CliRun> {
  const run = await held.run([...args, ...UNATTENDED]);
  assert.equal(run.status, 0, `${args.join(' ')}: ${run.stdout}${run.stderr}`);
  return run;
}

async function refused(
  held: Fixture,
  args: string[],
  status: number,
  said: RegExp,
): Promise<CliRun> {
  const before = read(held);
  const run = await held.run([...args, ...UNATTENDED]);
  assert.equal(run.status, status, `${args.join(' ')}: ${run.stdout}${run.stderr}`);
  assert.match(run.stderr, said, args.join(' '));
  assert.deepEqual(run.writes, [], args.join(' '));
  assert.equal(read(held), before, args.join(' '));
  return run;
}

interface Pair {
  command: string[];
  set: string[];
  files?: Record<string, unknown>;
  config?: string;
  /** Whether it changes anything on GitHub. */
  writes?: boolean;
}

const team = (command: string, ...args: string[]): string[] => ['edit', 'team', command, ...args];
const role = (command: string, ...args: string[]): string[] => ['edit', 'role', command, ...args];
const onAlpha = (area: string, command: string, ...args: string[]): string[] => [
  'edit',
  area,
  command,
  '--repo',
  'alpha',
  ...args,
];
const set = (key: string, value: string, ...rest: string[]): string[] => [
  'edit',
  'set',
  key,
  value,
  ...rest,
];
const inAlpha = ['--repo', 'alpha'];

const PAIRS: Pair[] = [
  {
    command: team('create', '--team', 'docs', '--name', 'Docs', '--privacy', 'closed'),
    set: set('organization.teams[docs]', '{ name: Docs, privacy: closed }'),
  },
  {
    command: team('create', '--team', 'docs'),
    set: set('organization.teams[docs]', '{ name: docs }'),
  },
  {
    command: team('update', '--team', 'core', '--description', 'Builds it'),
    set: set('organization.teams[core].description', 'Builds it'),
  },
  {
    command: team('delete', '--team', 'core'),
    set: set('organization.teams[core].mode', 'absent'),
  },
  {
    command: team('add', '--team', 'core', '--user', 'alice'),
    set: set('organization.teams[core].membership.members', '[bob, alice]'),
  },
  {
    command: team('remove', '--team', 'core', '--user', 'bob'),
    set: set('organization.teams[core].membership.members', '[]'),
  },
  {
    command: role('grant', '--role', 'auditor', '--user', 'alice'),
    set: set('organization.roles[auditor].users', '[bob, admin, alice]'),
  },
  {
    command: role('grant', '--role', 'auditor', '--team', 'core'),
    set: set('organization.roles[auditor].teams', '[core]'),
  },
  {
    command: role('revoke', '--role', 'auditor', '--user', 'bob'),
    set: set('organization.roles[auditor].users', '[admin]'),
  },
  {
    command: onAlpha('access', 'grant', '--user', 'alice', '--permission', 'write'),
    set: set('access.users[alice]', 'write', ...inAlpha),
  },
  {
    command: onAlpha('access', 'grant', '--team', 'core', '--permission', 'read'),
    set: set('access.teams[core]', 'read', ...inAlpha),
  },
  {
    command: onAlpha('access', 'revoke', '--user', 'alice'),
    set: set('access.users[alice]', 'none', ...inAlpha),
    writes: false,
  },
  {
    command: onAlpha('property', 'set', '--property', 'tier', '--value', 'gold'),
    set: set('properties[tier]', 'gold', ...inAlpha),
  },
  {
    command: ['edit', 'property', 'define', '--property', 'area', '--from', 'area.json'],
    set: ['edit', 'set', 'organization.properties[area]', '--from', 'area.json'],
    files: { 'area.json': { value_type: 'string' } },
  },
  {
    command: ['edit', 'property', 'delete', '--property', 'tier'],
    set: set('organization.properties[tier].mode', 'absent'),
  },
  {
    command: ['edit', 'ruleset', 'create', '--ruleset', 'main', '--from', 'main.json'],
    set: ['edit', 'set', 'organization.rulesets[main]', '--from', 'main.json'],
    files: {
      'main.json': { ...RULESET, repositories: { include: ['alpha'] } },
    },
  },
  {
    command: onAlpha('ruleset', 'create', '--ruleset', 'main', '--from', 'main.json'),
    set: ['edit', 'set', 'rulesets[main]', '--from', 'main.json', ...inAlpha],
    files: { 'main.json': RULESET },
  },
];

describe('a command of a resource', () => {
  for (const { command, set: equivalent, files = {}, config = CONFIG, writes = true } of PAIRS) {
    test(`${command.join(' ')} is its edit set, and leaves nothing to plan`, async () => {
      const [held, other] = [one(config), one(config)];
      for (const [file, content] of Object.entries(files)) {
        write(held, file, content);
        write(other, file, content);
      }
      const run = await applied(held, command);
      const same = await applied(other, equivalent);
      assert.equal(read(held), read(other));
      assert.deepEqual(sent(run), sent(same));
      assert.equal(run.writes.length > 0, writes, run.stdout);
      assert.match(read(held), /^# kept$/mu);

      const written = read(held);
      const again = await applied(held, command).catch((error: unknown) => {
        if (command[2] !== 'create') throw error;
        return undefined;
      });
      if (again) assert.deepEqual(again.writes, []);
      assert.equal(read(held), written);

      const plan = await held.run(['plan', '--format', 'json']);
      assert.equal(plan.status, 0, plan.stderr);
      assert.deepEqual(changesOf(plan), [], plan.stdout);
    });
  }

  test('has every command in the table above or in a test of its own', () => {
    const covered = new Set(PAIRS.map(({ command }) => `${command[1]} ${command[2]}`));
    assert.deepEqual(
      Object.keys(EDIT_COMMANDS).filter((name) => !covered.has(name)),
      ['property unset', 'ruleset update'],
    );
  });
});

function changesOf(run: CliRun): unknown[] {
  const document = JSON.parse(run.stdout) as {
    owners: Array<{ result: { changes: unknown[] } }>;
  };
  return document.owners.flatMap((owner) => owner.result.changes);
}

describe('edit team', () => {
  test('moves somebody between members and maintainers in one edit', async () => {
    const held = one();
    const run = await applied(
      held,
      team('add', '--team', 'core', '--user', 'bob', '--role', 'maintainer'),
    );
    assert.match(read(held), /maintainers: \[\s*admin, bob\s*\]/u);
    assert.match(read(held), /members: \[\s*\]/u);
    assert.deepEqual(sent(run), [
      ['PUT', '/orgs/acme/teams/core/memberships/bob', { role: 'maintainer' }],
    ]);
    const again = await applied(
      held,
      team('add', '--team', 'core', '--user', 'BOB', '--role', 'maintainer'),
    );
    assert.match(again.stdout, /Nothing to change\./u);
  });

  test('folds case as the duplicate check does', async () => {
    const held = one();
    const run = await applied(held, team('add', '--team', 'core', '--user', 'Bob'));
    assert.match(run.stdout, /Nothing to change\./u);
    assert.equal(read(held), CONFIG);
  });

  test('writes nothing when an authoritative team would be left naming nobody', async () => {
    const held = one(CONFIG.replace('        maintainers: [admin]\n', ''));
    await refused(held, team('remove', '--team', 'core', '--user', 'bob'), 4, /names nobody/u);
  });

  test('refuses to remove where nobody would be removed', async () => {
    const held = one(CONFIG.replace('        authoritative: true\n', ''));
    const run = await refused(
      held,
      team('remove', '--team', 'core', '--user', 'bob'),
      4,
      /organization\.teams\[core\]\.membership\.authoritative/u,
    );
    assert.match(run.stderr, /would leave the file and keep the access/u);
  });

  test('has nothing to do for a login nobody declares and nobody holds', async () => {
    const held = one();
    const run = await applied(held, team('remove', '--team', 'core', '--user', 'dave'));
    assert.match(run.stdout, /Nothing to change\./u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), CONFIG);
  });

  test('writes nothing when GitHub would file the new team under another slug', async () => {
    await refused(
      one(),
      team('create', '--team', 'docs', '--name', 'Docs Team'),
      4,
      /declare it under "docs-team"/u,
    );
  });

  test('declares only the membership of a team GitHub already has', async () => {
    const held = one('owner: acme\n');
    const run = await applied(held, team('add', '--team', 'core', '--user', 'alice'));
    assert.match(read(held), /organization:\s+teams:\s+core:\s+membership:\s+members:/u);
    assert.deepEqual(sent(run), [
      ['PUT', '/orgs/acme/teams/core/memberships/alice', { role: 'member' }],
    ]);
  });

  test('does not create a team by adding somebody to it', async () => {
    const held = one('owner: acme\n');
    await refused(
      held,
      team('add', '--team', 'docs', '--user', 'alice'),
      4,
      /no team "docs".*edit team create/u,
    );
  });

  test('refuses what the declaration does not allow', async () => {
    const held = one();
    await refused(held, team('create', '--team', 'core'), 4, /already declares.*team update/u);
    await refused(held, team('update', '--team', 'docs', '--name', 'x'), 4, /no team "docs"/u);
    await applied(held, team('delete', '--team', 'core'));
    for (const args of [
      team('create', '--team', 'core'),
      team('update', '--team', 'core', '--name', 'x'),
      team('add', '--team', 'core', '--user', 'alice'),
    ]) {
      await refused(held, args, 4, /mode: absent/u);
    }
  });

  test('declares a team it does not know absent', async () => {
    const held = one('owner: acme\n');
    await applied(held, team('delete', '--team', 'gone'));
    assert.match(read(held), /gone:\s+mode: absent/u);
  });

  test('deletes only with both flags, or with the owner typed', async () => {
    const held = one();
    const args = team('delete', '--team', 'core');
    const without = await held.run([...args, '--yes']);
    assert.equal(without.status, 4, without.stderr);
    assert.deepEqual(without.writes, []);
    assert.equal(read(held), CONFIG);
    const declined = await held.run(args, 'y\n');
    assert.equal(declined.status, 1, declined.stderr);
    assert.deepEqual(declined.writes, []);
    assert.equal(read(held), CONFIG);
    const typed = await held.run(args, 'acme\n');
    assert.equal(typed.status, 0, typed.stderr);
    assert.deepEqual(sent(typed), [['DELETE', '/orgs/acme/teams/core', undefined]]);
  });

  test('writes nothing when the planner refuses the deletion', async () => {
    const held = one(
      CONFIG.replace('  roles:\n', '    child: { name: child, parent: core }\n  roles:\n'),
      organization({
        teams: {
          core: { id: 21, name: 'Core', privacy: 'closed', members: {} },
          child: { id: 22, name: 'child', parent: 'core', members: {} },
        },
      }),
    );
    await refused(held, team('delete', '--team', 'core'), 4, /child/u);
  });

  test('writes an empty text, which has a meaning', async () => {
    const held = one(
      CONFIG,
      organization({
        teams: {
          core: {
            id: 21,
            name: 'Core',
            privacy: 'closed',
            description: 'old',
            members: { bob: 'member', admin: 'maintainer' },
          },
        },
      }),
    );
    const run = await applied(held, team('update', '--team', 'core', '--description', ''));
    assert.match(read(held), /description: ''|description: ""/u);
    assert.deepEqual(sent(run), [
      ['PATCH', '/orgs/acme/teams/core', { description: '', name: 'Core', privacy: 'closed' }],
    ]);
  });
});

describe('edit role', () => {
  test('refuses to revoke where the list is not authoritative', async () => {
    const held = one(CONFIG.replace('      authoritative: true\n      users', '      users'));
    await refused(
      held,
      role('revoke', '--role', 'auditor', '--user', 'bob'),
      4,
      /organization\.roles\[auditor\]\.authoritative/u,
    );
  });

  test('writes nothing when an authoritative role would be left naming nobody', async () => {
    const held = one(
      CONFIG.replace('users: [bob, admin]', 'users: [bob]'),
      organization({ roles: [{ id: 7, name: 'auditor', users: ['bob'], teams: [] }] }),
    );
    const before = read(held);
    const run = await held.run([
      ...role('revoke', '--role', 'auditor', '--user', 'bob'),
      ...UNATTENDED,
    ]);
    assert.ok(run.status === 2 || run.status === 4, run.stderr);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), before);
  });
});

describe('edit property', () => {
  const values = (...given: string[]): string[] =>
    onAlpha('property', 'set', '--property', 'tags', ...given.flatMap((v) => ['--value', v]));
  const sentValue = (run: CliRun): unknown =>
    (run.writes[0]?.body as { properties: Array<{ value: unknown }> }).properties[0]?.value;
  const withTags = (type: string): FakeOwner =>
    organization({ properties: { tags: { property_name: 'tags', value_type: type } } });

  test('makes a list of values when the definition takes several', async () => {
    const config =
      'owner: acme\norganization:\n  properties:\n    tags:\n' +
      '      value_type: multi_select\n      allowed_values: [a, b]\n';
    for (const given of [['a'], ['a', 'b']]) {
      const held = one(config, withTags('multi_select'));
      const run = await applied(held, values(...given));
      assert.deepEqual(sentValue(run), given);
    }
  });

  test('refuses several values for a property that takes one', async () => {
    const held = one();
    await refused(
      held,
      onAlpha('property', 'set', '--property', 'tier', '--value', 'gold', '--value', 'silver'),
      2,
      /takes one --value/u,
    );
  });

  test('takes one value as a text and several as a list when nothing defines it', async () => {
    const single = one('owner: acme\n', withTags('string'));
    assert.equal(sentValue(await applied(single, values('a'))), 'a');
    const several = one('owner: acme\n', withTags('multi_select'));
    assert.deepEqual(sentValue(await applied(several, values('a', 'b'))), ['a', 'b']);
  });

  test('clears the value on GitHub when it is empty', async () => {
    const held = one(
      CONFIG,
      organization({ repos: { alpha: repository({ properties: { tier: 'gold' } }) } }),
    );
    const run = await applied(
      held,
      onAlpha('property', 'set', '--property', 'tier', '--value', ''),
    );
    assert.equal(run.writes.length, 1, run.stdout);
    assert.ok(sentValue(run) === null || sentValue(run) === '', String(sentValue(run)));
  });

  test('stops managing a value, which GitHub keeps', async () => {
    const config = `${CONFIG}repos:\n  alpha:\n    properties:\n      tier: gold\n`;
    const owner = (): FakeOwner =>
      organization({ repos: { alpha: repository({ properties: { tier: 'gold' } }) } });
    const args = onAlpha('property', 'unset', '--property', 'tier');
    const [held, other] = [one(config, owner()), one(config, owner())];
    const run = await applied(held, args);
    await applied(other, ['edit', 'unset', 'properties[tier]', ...inAlpha]);
    assert.equal(read(held), read(other));
    assert.doesNotMatch(read(held), /tier: gold/u);
    assert.deepEqual(run.writes, []);
    const again = await applied(held, args);
    assert.match(again.stdout, /Nothing to change\./u);
    const unsynchronized = await held.run([...args, '--no-yaml-sync']);
    assert.equal(unsynchronized.status, 2, unsynchronized.stderr);
  });
});

describe('edit ruleset', () => {
  const update = (file: string): string[] =>
    onAlpha('ruleset', 'update', '--ruleset', 'main', '--from', file);
  const create = (file: string): string[] =>
    onAlpha('ruleset', 'create', '--ruleset', 'main', '--from', file);
  const declared =
    'owner: acme\nrepos:\n  alpha:\n    rulesets:\n      - { name: main, enforcement: disabled, ' +
    'block_force_push: true, target_branches: ["~DEFAULT_BRANCH"] }\n';

  test('replaces a declared entry whole', async () => {
    const held = one(declared);
    write(held, 'main.json', RULESET);
    await applied(held, update('main.json'));
    assert.match(read(held), /block_deletion/u);
    assert.doesNotMatch(read(held), /block_force_push/u);
    const written = read(held);
    const again = await applied(held, update('main.json'));
    assert.deepEqual(again.writes, []);
    assert.equal(read(held), written);
  });

  test('creates only what is not declared, and updates only what is', async () => {
    const held = one(declared);
    write(held, 'main.json', RULESET);
    await refused(held, create('main.json'), 4, /already declares.*ruleset update/u);
    const empty = one('owner: acme\n');
    write(empty, 'main.json', RULESET);
    await refused(empty, update('main.json'), 4, /no ruleset "main"/u);
  });

  test('refuses a name in the file that is not the one of --ruleset', async () => {
    const held = one('owner: acme\n');
    write(held, 'other.json', { ...RULESET, name: 'other' });
    await refused(held, create('other.json'), 2, /name|main/u);
    write(held, 'list.json', [RULESET]);
    await refused(held, create('list.json'), 2, /one mapping/u);
  });

  test('does not hide an inherited list', async () => {
    const config =
      'owner: acme\ndefaults:\n  rulesets:\n' +
      '    - { name: base, enforcement: active, block_deletion: true, target_branches: ["~DEFAULT_BRANCH"] }\n';
    for (const [command, name] of [
      ['create', 'main'],
      ['update', 'base'],
    ] as const) {
      const held = one(config);
      write(held, 'main.json', RULESET);
      const args = onAlpha('ruleset', command, '--ruleset', name, '--from', 'main.json');
      await refused(held, args, 4, /defaults/u);
    }
  });

  test('cannot delete one', async () => {
    const held = one();
    const run = await held.run(['edit', 'ruleset', 'delete', '--ruleset', 'main']);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /cannot express deleting a ruleset/u);
    assert.deepEqual(run.requests, []);
  });
});

describe('the options of a command of a resource', () => {
  test('are checked before any request', async () => {
    const held = one();
    const token = `ghp_${'a1B2'.repeat(9)}`;
    for (const [args, said] of [
      [team('create'), /needs --team/u],
      [team('update', '--team', 'core'), /needs one of --name/u],
      [team('add', '--team', 'core'), /needs --user/u],
      [team('add', '--team', 'core', '--user', 'a', '--role', 'owner'), /member, maintainer/u],
      [team('create', '--team', 'x', '--privacy', 'open'), /secret, closed/u],
      [team('create', '--team', '-x'), /--team/u],
      [team('create', '--team', ''), /--team/u],
      [team('create', '--team', 'a\u0007b'), /--team/u],
      [team('create', '--team', 'a]b'), /--team/u],
      [team('create', '--team', token), /token/u],
      [team('create', '--team', 'x', '--permission', 'read'), /--permission/u],
      [team('create', '--team', 'x', 'extra'), /Unexpected argument/u],
      [role('grant', '--role', 'auditor'), /exactly one of --user and --team/u],
      [role('grant', '--role', 'auditor', '--user', 'a', '--team', 'b'), /exactly one/u],
      [['edit', 'access', 'grant', '--user', 'a', '--permission', 'read'], /needs --repo/u],
      [onAlpha('access', 'grant', '--user', 'a'), /needs --permission/u],
      [onAlpha('property', 'set', '--property', 'tier'), /needs --value/u],
      [['edit', 'team'], /create \| update \| delete \| add \| remove/u],
      [['edit', 'team', 'rename'], /Unknown subcommand: edit team rename/u],
      [['edit', 'label', 'add'], /Unknown subcommand: edit label/u],
    ] as const) {
      const run = await held.run([...args]);
      assert.equal(run.status, 2, `${args.join(' ')}: ${run.stderr}`);
      assert.match(run.stderr, said, args.join(' '));
      assert.ok(!`${run.stdout}${run.stderr}`.includes(token));
      assert.deepEqual(run.requests, []);
    }
    assert.equal(read(held), CONFIG);
  });

  test('are documented by the help of the command', async () => {
    const held = one();
    for (const name of Object.keys(EDIT_COMMANDS)) {
      const run = await held.run(['edit', ...name.split(' '), '--help']);
      assert.equal(run.status, 0, run.stderr);
      assert.match(run.stdout, new RegExp(`octoform edit ${name}`, 'u'));
      assert.deepEqual(run.requests, []);
    }
  });
});

describe('a command of a resource in the shared flow', () => {
  const grant = onAlpha('access', 'grant', '--user', 'alice', '--permission', 'write');

  test('edits the imported file that declares the value', async () => {
    const root = 'owner: acme\nimports: [teams.yml]\n';
    const held = one(root);
    write(held, 'teams.yml', CONFIG.replace('owner: acme\n', ''));
    await applied(held, team('add', '--team', 'core', '--user', 'alice'));
    assert.match(read(held, 'teams.yml'), /members: \[bob, alice\]/u);
    assert.equal(read(held), root);
  });

  test('writes one file, and refuses when an edit would need two', async () => {
    const held = one('owner: acme\nimports: [members.yml, maintainers.yml]\n');
    write(
      held,
      'members.yml',
      'organization: { teams: { core: { membership: { members: [bob] } } } }\n',
    );
    write(
      held,
      'maintainers.yml',
      'organization: { teams: { core: { membership: { maintainers: [admin] } } } }\n',
    );
    const before = [read(held, 'members.yml'), read(held, 'maintainers.yml')];
    await refused(
      held,
      team('add', '--team', 'core', '--user', 'bob', '--role', 'maintainer'),
      4,
      /by hand/u,
    );
    assert.deepEqual([read(held, 'members.yml'), read(held, 'maintainers.yml')], before);
  });

  test('needs --owner when the file declares several accounts', async () => {
    const config = 'version: 1\nowners:\n  acme:\n  globex:\n';
    const held = fixture(config, { acme: organization(), globex: organization({ id: 12 }) });
    const unnamed = await held.run([...grant, '--yes']);
    assert.equal(unnamed.status, 2, unnamed.stderr);
    assert.deepEqual(unnamed.requests, []);
    const run = await applied(held, [...grant, '--owner', 'globex']);
    assert.equal(run.writes[0]?.path, '/repos/globex/alpha/collaborators/alice');
    const teams = await applied(held, [...team('create', '--team', 'docs'), '--owner', 'globex']);
    assert.deepEqual(
      teams.writes.map(({ path }) => path),
      ['/orgs/globex/teams'],
    );
  });

  test('writes nothing for an excluded or unmanaged repository', async () => {
    for (const settings of [
      'exclude: { repos: [alpha] }\n',
      'repos: { alpha: { manage: false } }\n',
    ]) {
      const held = one(`owner: acme\n${settings}`);
      await refused(held, grant, 4, /alpha/u);
    }
  });

  test('writes nothing for a repository that moved', async () => {
    const held = one('owner: acme\n', {
      ...organization(),
      redirects: { old: 'acme/alpha' },
    });
    await refused(
      held,
      ['edit', 'access', 'grant', '--repo', 'old', '--user', 'alice', '--permission', 'write'],
      4,
      /old/u,
    );
  });

  test('writes nothing when the planner cannot read', async () => {
    const held = one('owner: acme\n');
    held.edit((state) => (state.failures['GET /repos/acme/alpha/collaborators'] = 500));
    const run = await held.run([...grant, ...UNATTENDED]);
    assert.equal(run.status, 4, run.stderr);
    assert.match(run.stderr, /could not read who already has access/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n');
  });

  test('writes nothing when property values cannot be read', async () => {
    const held = one();
    held.edit((state) => (state.failures['GET /repos/acme/alpha/properties/values'] = 403));
    const run = await held.run([
      ...onAlpha('property', 'set', '--property', 'tier', '--value', 'gold'),
      ...UNATTENDED,
    ]);
    assert.ok(run.status !== 0, run.stdout);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), CONFIG);
  });

  test('writes nothing when the question gets no answer', async () => {
    const held = one();
    const run = await held.run(grant, '');
    assert.notEqual(run.status, 0, run.stdout);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), CONFIG);
  });

  test('keeps the edited file when one of several changes fails', async () => {
    const held = one();
    held.edit((state) => (state.failures['PUT /orgs/acme/teams/core/memberships/alice'] = 500));
    const run = await held.run([
      'edit',
      'set',
      'organization.teams[core].membership.members',
      '[alice, carol2]',
      ...UNATTENDED,
      '--format',
      'json',
    ]);
    assert.equal(run.status, 5, run.stdout);
    assert.ok(run.writes.length > 1, run.stdout);
    assert.match(read(held), /carol2/u);
    assert.match(run.stdout, /"outcome": "failed"/u);
  });

  test(
    'keeps the permissions of the file',
    {
      skip: process.platform === 'win32' && 'Windows has no file mode to keep',
    },
    async () => {
      const held = one();
      const path = join(held.dir, 'octoform.yml');
      chmodSync(path, 0o600);
      await applied(held, grant);
      assert.equal(statSync(path).mode & 0o777, 0o600);
    },
  );

  test('runs as the exported edit() does', () => {
    const held = one();
    const other = one();
    const url = (path: string): string => new URL(path, import.meta.url).href;
    const script =
      `import { createClient, edit } from '${url('../src/index.js')}';\n` +
      `const done = await edit(createClient('fake-token'), 'octoform.yml', 'acme',\n` +
      `  { action: 'set', key: 'access.users[alice]', value: 'write', repo: 'alpha' },\n` +
      `  { yes: true });\n` +
      `process.exitCode = done.status;\n`;
    const library = spawnSync(
      process.execPath,
      ['--import', url('./support/fake-github.js'), '--input-type=module', '--eval', script],
      {
        cwd: held.dir,
        env: { ...process.env, FAKE_GITHUB_STATE: join(held.dir, 'github.json') },
        encoding: 'utf8',
      },
    );
    assert.equal(library.status, 0, library.stderr);
    const writes = held.state().requests.filter((request) => request.method !== 'GET');
    return applied(other, grant).then((run) => {
      assert.equal(read(held), read(other));
      assert.deepEqual(
        writes
          .filter(({ path }) => path !== '/graphql')
          .map(({ method, path, body }) => [method, path, body]),
        sent(run),
      );
    });
  });

  test('applies without writing under --no-yaml-sync', async () => {
    const held = one();
    const run = await applied(held, [...grant, '--no-yaml-sync']);
    assert.equal(run.writes.length, 1);
    assert.equal(read(held), CONFIG);
  });
});

interface Reported {
  error?: { code: string };
  owners?: Array<{
    error?: { code: string; message: string };
    result: { imported?: boolean; blocked?: Array<{ key: string; blocked?: string }> };
  }>;
}

async function reported(held: Fixture, args: string[]): Promise<[CliRun, Reported]> {
  const run = await held.run([...args, '--format', 'json']);
  return [run, JSON.parse(run.stdout) as Reported];
}

/** Answer yes once something has happened on GitHub while the question was open. */
function meanwhile(held: Fixture, args: string[], change: Parameters<Fixture['edit']>[0]) {
  return held.run(args, undefined, {
    answerWhenAsked: {
      question: '?',
      get reply() {
        held.edit(change);
        return 'y\n';
      },
    },
  });
}

const coreTeam = (extra: Record<string, unknown> = {}, members?: Record<string, string>) =>
  organization({
    teams: {
      core: {
        id: 21,
        name: 'Core',
        privacy: 'closed',
        members: members ?? { bob: 'member', admin: 'maintainer' },
        ...extra,
      },
    },
  });

describe('a difference already pending on what an edit changes', () => {
  const describeCore = team('update', '--team', 'core', '--description', 'Builds it');

  test('stops an edit whose request would take it along', async () => {
    const held = one(CONFIG, coreTeam({ privacy: 'secret' }));
    const run = await refused(held, describeCore, 4, /has other pending changes/u);
    assert.match(run.stderr, /organization\.teams\.core.*"octoform plan" and "octoform apply"/su);
    const [asked, document] = await reported(held, describeCore);
    assert.equal(asked.status, 4, asked.stderr);
    assert.deepEqual(asked.writes, []);
    assert.equal(document.owners?.[0]?.error?.code, 'run.blocked');
  });

  test('stops an edit of another rule of a ruleset changed by hand', async () => {
    const config =
      'owner: acme\nrepos:\n  alpha:\n    rulesets:\n      - { name: main, enforcement: active, ' +
      'required_approvals: 1, target_branches: ["~DEFAULT_BRANCH"] }\n';
    const held = one(config);
    const created = await held.run(['apply', '--repo', 'alpha', '--yes']);
    assert.equal(created.status, 0, created.stderr);
    held.edit((state) => {
      const rules = state.owners.acme?.repos.alpha?.rulesets[0]?.rules as Array<{
        type: string;
        parameters?: Record<string, unknown>;
      }>;
      const parameters = rules.find(({ type }) => type === 'pull_request')?.parameters;
      assert.ok(parameters);
      parameters.required_approving_review_count = 2;
    });
    await refused(
      held,
      set('rulesets[main].block_deletion', 'true', ...inAlpha),
      4,
      /rulesets\.main.*other pending changes/su,
    );
  });

  test('does not stop an edit of the very thing that is pending', async () => {
    const held = one(
      CONFIG.replace('      privacy: closed\n', '      description: old\n'),
      coreTeam({ description: 'by hand' }),
    );
    const run = await applied(held, describeCore);
    assert.equal(run.writes.length, 1, run.stdout);
  });

  test('does not stop a field that a wider layer and GitHub disagree on', async () => {
    const held = one(
      'owner: acme\ndefaults: { repo: { description: wide } }\n',
      organization({ repos: { alpha: repository({ settings: { description: 'by hand' } }) } }),
    );
    const run = await applied(held, set('repo.description', 'new', ...inAlpha));
    assert.equal(run.writes.length, 1, run.stdout);
  });

  test('does not stop adding somebody while somebody else is pending', async () => {
    const held = one(
      CONFIG.replace('members: [bob]', 'members: [bob, alice]'),
      organization({ members: ['alice', 'bob', 'dave'] }),
    );
    const run = await applied(held, team('add', '--team', 'core', '--user', 'dave'));
    assert.deepEqual(
      run.writes.map(({ path }) => path),
      ['/orgs/acme/teams/core/memberships/dave'],
    );
  });

  test('does not stop unset', async () => {
    const held = one(
      CONFIG.replace('      privacy: closed\n', '      privacy: closed\n      description: x\n'),
      coreTeam({ privacy: 'secret', description: 'x' }),
    );
    await applied(held, ['edit', 'unset', 'organization.teams[core].description']);
  });
});

describe('edit team add without --role', () => {
  const add = (user: string, ...rest: string[]): string[] =>
    team('add', '--team', 'core', '--user', user, ...rest);
  const asked = /--role member or --role maintainer/u;

  test('leaves a maintainer the file lists where they are', async () => {
    const held = one();
    const run = await applied(held, add('admin'));
    assert.match(run.stdout, /Nothing to change\./u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), CONFIG);
  });

  test('refuses a maintainer only GitHub knows', async () => {
    await refused(one('owner: acme\n'), add('admin'), 4, asked);
  });

  test('refuses to apply a pending demotion', async () => {
    const held = one(CONFIG, coreTeam({}, { bob: 'maintainer', admin: 'maintainer' }));
    await refused(held, add('bob'), 4, asked);
    const run = await applied(held, add('bob', '--role', 'member'));
    assert.equal(run.writes.length, 1, run.stdout);
  });

  test('takes an organization owner as a maintainer only until the file says otherwise', async () => {
    const owner = coreTeam({}, { dave: 'member' });
    owner.admins = ['dave'];
    const held = one('owner: acme\n', owner);
    await refused(held, add('dave'), 4, asked);
    await applied(held, add('dave', '--role', 'member'));
    const again = await applied(held, add('dave'));
    assert.match(again.stdout, /Nothing to change\./u);
  });
});

describe('GitHub changing while the question is open', () => {
  const describeCore = team('update', '--team', 'core', '--description', 'Builds it');

  test('stops the run when the edit would cause something else', async () => {
    const held = one();
    const run = await meanwhile(held, [...describeCore, '--format', 'json'], (state) => {
      const found = state.owners.acme?.teams.core;
      assert.ok(found);
      found.privacy = 'secret';
    });
    assert.equal(run.status, 4, run.stderr);
    assert.match(run.stdout, /"run\.state-conflict"/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), CONFIG);
  });

  test('stops a run that was only going to write the file', async () => {
    const held = one('owner: acme\n');
    const run = await meanwhile(held, set('features.wiki', 'true', ...inAlpha), (state) => {
      const found = state.owners.acme?.repos.alpha;
      assert.ok(found);
      found.settings.has_wiki = false;
    });
    assert.equal(run.status, 4, run.stderr);
    assert.match(run.stderr, /GitHub changed while the command ran/u);
    assert.deepEqual(run.writes, []);
    assert.equal(read(held), 'owner: acme\n');
  });

  test('goes on when what the edit causes is the same', async () => {
    const held = one();
    const run = await meanwhile(held, describeCore, (state) => {
      const found = state.owners.acme?.repos.beta;
      assert.ok(found);
      found.settings.has_wiki = false;
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.writes.length, 1);
  });

  test('plans once with --yes, and again after a question', async () => {
    const listings = (run: CliRun): number =>
      run.requests.filter(({ path }) => path === '/orgs/acme/teams').length;
    const unattended = await applied(one(), describeCore);
    const answered = await one().run(describeCore, 'y\n');
    assert.equal(answered.status, 0, answered.stderr);
    assert.equal(listings(answered), 2 * listings(unattended));
  });
});

describe('an edited file that the root imports', () => {
  const add = team('add', '--team', 'core', '--user', 'alice', '--yes');

  test('is said to be one others may import', async () => {
    const root = 'owner: acme\nimports: [common.yml]\n';
    const [held, other] = [one(root), one(root)];
    for (const fixtures of [held, other]) {
      write(fixtures, 'common.yml', CONFIG.replace('owner: acme\n', ''));
    }
    const run = await held.run(add);
    assert.equal(run.status, 0, run.stderr);
    assert.match(
      run.stdout,
      /^File: .*common\.yml, imported by .*octoform\.yml\. Another configuration may import it too\.$/mu,
    );
    const [, document] = await reported(other, add);
    assert.equal(document.owners?.[0]?.result.imported, true);
  });

  test('is not said of the root', async () => {
    const [run, document] = await reported(one(), add);
    assert.equal(run.status, 0, run.stderr);
    assert.ok(!('imported' in (document.owners?.[0]?.result ?? {})));
    assert.doesNotMatch(run.stderr, /may import it too/u);
  });
});

describe('a secret of the run given to edit', () => {
  const secret = 'not-shaped-like-a-token';

  test('is refused without being repeated, before any request', async () => {
    const held = one();
    write(held, 'ruleset.json', { ...RULESET, exclude: [secret] });
    for (const args of [
      set('actions.variables.A', secret, ...inAlpha),
      set(`actions.variables.${secret}`, 'x', ...inAlpha),
      set('actions.variables.A', 'fake-token', ...inAlpha),
      ['edit', 'unset', `actions.variables.${secret}`, ...inAlpha],
      team('create', '--team', secret),
      team('create', '--team', 'x', '--description', `about ${secret}`),
      onAlpha('ruleset', 'create', '--ruleset', 'main', '--from', 'ruleset.json'),
      ['edit', 'set', 'rulesets[main]', '--from', 'ruleset.json', ...inAlpha],
    ]) {
      const run = await held.run([...args, '--format', 'json'], undefined, {
        env: { OCTOFORM_SECRET_X: secret },
      });
      assert.equal(run.status, 2, `${args.join(' ')}: ${run.stderr}`);
      assert.match(run.stdout, /"usage\.invalid-value"/u);
      assert.ok(!`${run.stdout}${run.stderr}`.includes(secret), args.join(' '));
      assert.ok(!`${run.stdout}${run.stderr}`.includes('fake-token'), args.join(' '));
      assert.deepEqual(run.requests, []);
    }
    assert.equal(read(held), CONFIG);
  });
});

describe('a value for a property declared absent', () => {
  const config = `${CONFIG.replace(
    '      value_type: single_select\n      allowed_values: [gold, silver]\n',
    '      mode: absent\n',
  )}repos:\n  alpha:\n    properties:\n      tier: gold\n`;

  test('is blocked by the plan, which names the declaration', async () => {
    const [run, document] = await reported(one(config), ['plan']);
    const change = document.owners?.[0]?.result.blocked?.find(
      ({ key }) => key === 'properties.tier',
    );
    assert.match(change?.blocked ?? '', /organization\.properties\.tier\.mode/u, run.stdout);
  });

  test('is named by property delete, which goes on', async () => {
    const held = one(`${CONFIG}repos:\n  alpha:\n    properties:\n      tier: gold\n`);
    const run = await applied(held, ['edit', 'property', 'delete', '--property', 'tier']);
    assert.match(run.stdout, /^Note: "repos" still declares a value of "tier" for alpha\./mu);
    assert.equal(run.writes.length, 1);
    await refused(
      held,
      onAlpha('property', 'set', '--property', 'tier', '--value', 'silver'),
      4,
      /organization\.properties\.tier\.mode/u,
    );
  });
});

describe('the text of an edit', () => {
  const describeCore = team('update', '--team', 'core', '--description', 'Builds it');

  test('never leaves two blank lines', async () => {
    for (const args of [
      [...describeCore, '--yes'],
      [...describeCore, '--yes', '--no-yaml-sync'],
      describeCore,
    ]) {
      const run = await one().run(args, 'y\n');
      assert.equal(run.status, 0, run.stderr);
      assert.doesNotMatch(run.stdout.replaceAll('\r\n', '\n'), /\n\n\n/u, run.stdout);
    }
  });
});

describe('a blocked change under what a command edits', () => {
  /** The account this run acts as is not named, so the membership is refused as a whole. */
  const locked = CONFIG.replace('        maintainers: [admin]\n', '').replace(
    'members: [bob]',
    'members: [bob, alice]',
  );
  const members = { bob: 'member', alice: 'member' };
  const leaver = team('remove', '--team', 'core', '--user', 'bob');
  const revoked = role('revoke', '--role', 'auditor', '--user', 'bob');
  const holders = CONFIG.replace('users: [bob, admin]', 'users: [bob, alice]');
  const auditor = () =>
    organization({ roles: [{ id: 7, name: 'auditor', users: ['bob', 'admin'], teams: [] }] });
  const unreadable = (held: Fixture, route: string): Fixture => {
    held.edit((state) => {
      state.failures = { [route]: 403 };
    });
    return held;
  };
  const nothingClaimed = (run: CliRun): void => {
    assert.doesNotMatch(run.stdout, /already matches|only the file changes/u);
  };

  test('refuses to remove a member the lockout guard keeps', async () => {
    const held = one(locked, coreTeam({}, members));
    nothingClaimed(await refused(held, leaver, 4, /it would remove "admin"/u));
    const [run, document] = await reported(held, leaver);
    assert.equal(run.status, 4, run.stderr);
    assert.equal(document.owners?.[0]?.error?.code, 'run.blocked');
  });

  test('refuses it again once the file no longer lists the member', async () => {
    const held = one(locked.replace('[bob, alice]', '[alice]'), coreTeam({}, members));
    await refused(held, leaver, 4, /it would remove "admin"/u);
  });

  test('refuses to remove a member of a team that cannot be read', async () => {
    const held = unreadable(
      one(CONFIG.replace('members: [bob]', 'members: [bob, alice]'), coreTeam({}, members)),
      'GET /orgs/acme/teams/core/members',
    );
    nothingClaimed(await refused(held, leaver, 4, /could not read who is on/u));
    await refused(
      held,
      set('organization.teams[core].membership.members', '[alice]'),
      4,
      /could not read who is on/u,
    );
  });

  test('refuses to revoke a role the lockout guard keeps', async () => {
    const held = one(holders, auditor());
    nothingClaimed(await refused(held, revoked, 4, /revoke the role from "admin"/u));
  });

  test('refuses to revoke a role whose holders cannot be read', async () => {
    const held = unreadable(one(CONFIG, auditor()), 'GET /orgs/acme/organization-roles/7/users');
    nothingClaimed(await refused(held, revoked, 4, /could not read who holds/u));
  });

  test('refuses to revoke access that cannot be read', async () => {
    const config = 'owner: acme\nrepos:\n  alpha:\n    access: { users: { bob: admin } }\n';
    const held = unreadable(one(config), 'GET /repos/acme/alpha/collaborators');
    nothingClaimed(
      await refused(held, onAlpha('access', 'revoke', '--user', 'bob'), 4, /access\.users\.bob/u),
    );
  });

  test('does not say GitHub matches while something pending on it is left', async () => {
    const held = one(
      CONFIG.replace('members: [bob]', 'members: [bob, alice, carol]'),
      organization({
        members: ['alice', 'bob', 'carol'],
        teams: {
          core: {
            id: 21,
            name: 'Core',
            privacy: 'closed',
            members: { bob: 'member', admin: 'maintainer' },
          },
        },
      }),
    );
    const run = await applied(held, team('remove', '--team', 'core', '--user', 'carol'));
    assert.doesNotMatch(run.stdout, /already matches/u);
    assert.match(run.stdout, /pending/u);
  });
});
