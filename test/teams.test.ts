import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planOrganization } from '../src/core/organization.js';
import {
  describeTeam,
  readTeam,
  sameTeam,
  teamBody,
  teamProblems,
} from '../src/resources/teams/model.js';
import { fixture } from './support/cli-harness.js';
import type { Blocked, ExistingTeam, OrganizationPolicy, TeamPolicy } from '../src/types/index.js';

const texts = (problems: readonly Blocked[] = []): string[] =>
  problems.map((problem) => problem.blocked);

const platform = readTeam({
  id: 1,
  slug: 'platform',
  name: 'Platform',
  description: 'Runs the platform',
  privacy: 'closed',
  notification_setting: 'notifications_enabled',
  parent: null,
}) as ExistingTeam;

const oncall = readTeam({
  id: 2,
  slug: 'platform-oncall',
  name: 'Platform On-call',
  privacy: 'closed',
  notification_setting: 'notifications_disabled',
  parent: { slug: 'platform' },
}) as ExistingTeam;

const held: Record<string, ExistingTeam> = { platform, 'platform-oncall': oncall };

const planned = (teams: OrganizationPolicy['teams'], existing = held) =>
  planOrganization('acme', 'org', { teams: existing }, { teams });

const map = (entries: Record<string, TeamPolicy>) => new Map(Object.entries(entries));

test('a team is read into the fields a policy declares', () => {
  assert.equal(platform.slug, 'platform');
  assert.equal(platform.notifications, true);
  assert.equal(oncall.notifications, false);
  assert.equal(oncall.parent, 'platform');
  assert.equal(platform.parent, null);
});

test('the notification setting is a boolean wearing two long strings', () => {
  assert.equal(
    teamBody('a', { notifications: false }, false).notification_setting,
    'notifications_disabled',
  );
  assert.equal(
    teamBody('a', { notifications: true }, false).notification_setting,
    'notifications_enabled',
  );
});

test('a team with no name is called by the slug it is declared under', () => {
  assert.equal(teamBody('platform', {}, true).name, 'platform');
  assert.equal(teamBody('platform', { name: 'Platform' }, true).name, 'Platform');
});

test('only the declared fields are sent, since this endpoint patches', () => {
  assert.deepEqual(teamBody('platform', { description: 'New' }, false), { description: 'New' });
});

test('an empty parent detaches, since null already means stop managing', () => {
  assert.equal(teamBody('a', { parent: '' }, false).parent_team_slug, null);
  assert.equal(teamBody('a', { parent: 'platform' }, false).parent_team_slug, 'platform');
});

test('a team that already says what the policy declares is not a change', () => {
  assert.equal(sameTeam(platform, 'platform', { privacy: 'closed' }), true);
  assert.equal(sameTeam(platform, 'platform', { privacy: 'secret' }), false);
  assert.equal(sameTeam(oncall, 'platform-oncall', { parent: 'platform' }), true);
  assert.equal(sameTeam(platform, 'platform', { parent: 'platform' }), false);
});

test('a parent that is neither declared nor existing is refused', () => {
  const problems = teamProblems(map({ child: { parent: 'nobody' } }), held);

  assert.match(texts(problems.get('child')).join('; '), /neither declared nor an existing team/u);
});

test('a nested team cannot be secret, and neither can one with children', () => {
  const nested = teamProblems(map({ child: { parent: 'platform', privacy: 'secret' } }), held);
  const withChildren = teamProblems(
    map({ platform: { privacy: 'secret' }, child: { parent: 'platform' } }),
    held,
  );

  assert.match(texts(nested.get('child')).join('; '), /with a parent cannot be secret/u);
  assert.match(texts(withChildren.get('platform')).join('; '), /with children cannot be secret/u);
});

test('deleting a parent whose children the file declares is refused', () => {
  const problems = teamProblems(
    map({ platform: { mode: 'absent' }, 'platform-oncall': { parent: 'platform' } }),
    held,
  );

  assert.match(texts(problems.get('platform')).join('; '), /would delete platform-oncall with it/u);
});

test('a team declared under a parent that is itself being deleted is refused', () => {
  const problems = teamProblems(
    map({ platform: { mode: 'absent' }, child: { parent: 'platform', mode: 'absent' } }),
    held,
  );

  assert.match(texts(problems.get('child')).join('; '), /declared absent/u);
});

test('parents that lead back round are refused rather than waited on forever', () => {
  const problems = teamProblems(map({ a: { parent: 'b' }, b: { parent: 'a' } }), {});

  assert.match(texts(problems.get('a')).join('; '), /lead back to itself/u);
  assert.match(texts(problems.get('b')).join('; '), /lead back to itself/u);
});

test('a matching team is not planned', () => {
  assert.deepEqual(planned({ platform: { name: 'Platform', privacy: 'closed' } }), []);
});

test('a team belongs to the owner, so it names no repository', () => {
  const [change] = planned({ design: { name: 'Design' } });

  assert.equal(change?.repo, undefined);
  assert.equal(change?.key, 'organization.teams.design');
  assert.equal(change?.operation, 'create');
  assert.deepEqual(change?.payload, { team: 'design', body: { name: 'Design' } });
});

test('a child waits for a parent the same run is creating, and only then', () => {
  const creatingBoth = planned({ design: {}, 'design-oncall': { parent: 'design' } }, {});
  const child = creatingBoth.find((change) => change.key.endsWith('design-oncall'));
  const existingParent = planned({ 'platform-new': { parent: 'platform' } });

  assert.deepEqual(child?.prerequisites, ['acme#organization.teams.design']);
  assert.deepEqual(existingParent[0]?.prerequisites, []);
});

test('a renamed team is renamed rather than created a second time', () => {
  const [change] = planned({ core: { name: 'Core', rename_from: ['platform'] } });

  assert.equal(change?.operation, 'update');
  assert.equal((change?.payload as { team: string }).team, 'platform');
  assert.equal((change?.payload as { body: { name: string } }).body.name, 'Core');
});

test('showing a secret team to the whole organisation is sensitive', () => {
  const secret: ExistingTeam = { ...platform, privacy: 'secret' };
  const [widening] = planned({ platform: { privacy: 'closed' } }, { platform: secret });
  const [describing] = planned({ platform: { description: 'Something else' } });

  assert.equal(widening?.risk, 'sensitive');
  assert.equal(describing?.risk, 'normal');
});

test('deleting a team is destructive, because its children go with it', () => {
  const [change] = planned({ 'platform-oncall': { mode: 'absent' } });

  assert.equal(change?.operation, 'delete');
  assert.equal(change?.risk, 'destructive');
  assert.deepEqual(change?.payload, { team: 'platform-oncall', remove: true });
});

test('a team nobody has and nobody declared absent is nothing to do', () => {
  assert.deepEqual(planned({ gone: { mode: 'absent' } }), []);
});

test('teams that could not be read block rather than being created again', () => {
  const [change] = planOrganization('acme', 'org', {}, { teams: { design: {} } });

  assert.match(String(change?.blocked), /could not read the organization teams/u);
});

test('a personal account is told it has no teams', () => {
  const [change] = planOrganization('someone', 'user', undefined, { teams: { design: {} } });

  assert.match(String(change?.blocked), /has no teams/u);
});

test('a cancelled team is not a change', () => {
  assert.deepEqual(planned({ design: null }), []);
});

test('a team reads as a sentence in the report', () => {
  assert.equal(
    describeTeam('platform-oncall', oncall),
    'platform-oncall (Platform On-call); closed; notifications off; under platform',
  );
  assert.equal(describeTeam('design', { privacy: 'secret' }), 'design; secret');
});

test('a name GitHub would file under another slug is refused before the team is created', () => {
  const [change, person] = planned(
    { platform: { name: 'Platform Team', membership: { members: ['alice'] } } },
    {},
  ).sort((a) => (a.key === 'organization.teams.platform' ? -1 : 1));

  assert.equal(change?.operation, 'create');
  assert.equal(change?.blockedCode, 'declaration.invalid');
  assert.match(
    String(change?.blocked),
    /"platform-team".*declare it under "platform-team".*rename_from: \[platform\]/u,
  );
  assert.equal(person?.blockedCode, 'dependency.blocked');
});

test('the slug of a name ignores accents, joins the rest with one hyphen and keeps underscores', () => {
  const changes = planned(
    {
      'octoform_tmp-equipo-a': { name: 'Octoform_Tmp  Équipo.A' },
      'diseno-web_2': { name: '  Diseño & Web_2! ' },
    },
    {},
  );

  assert.deepEqual(
    changes.map((change) => change.blocked),
    [undefined, undefined],
  );
});

test('a team that exists under its key with the declared name is not refused', () => {
  const odd: ExistingTeam = { ...platform, name: 'Platform Team' };
  const [change] = planned(
    { platform: { name: 'Platform Team', description: 'New' } },
    { platform: odd },
  );

  assert.equal(change?.operation, 'update');
  assert.equal(change?.blocked, undefined);
});

test('a new name or a rename that would move the slug elsewhere is refused', () => {
  const [renaming] = planned({ platform: { name: 'Platform Team' } });
  const [moving] = planned({ core: { name: 'Core Team', rename_from: ['platform'] } });

  assert.match(String(renaming?.blocked), /"platform-team"/u);
  assert.match(String(moving?.blocked), /"core-team"/u);
});

test('a rename that declares no name sends the key as the name', () => {
  const [change] = planned({ core: { rename_from: ['platform'] } });

  assert.deepEqual(change?.payload, { team: 'platform', body: { name: 'core' } });
});

test('an existing team moved under a parent this run creates waits for it', () => {
  const changes = planned({ platform: { parent: 'design' }, design: {} });
  const moved = changes.find((change) => change.key === 'organization.teams.platform');

  assert.equal(moved?.operation, 'update');
  assert.deepEqual(moved?.prerequisites, ['acme#organization.teams.design']);
});

const creating = 'POST /orgs/acme/teams';

async function applied(config: string, failure: number, message: string, entry?: string) {
  const held = fixture(config, {
    acme: {
      id: 1,
      kind: 'org',
      settings: {},
      repos: {},
      properties: {},
      rulesets: [],
      roles: [],
      teams: { platform: { id: 2, name: 'platform', members: {} } },
    },
  });
  held.edit((state) => {
    state.failures[creating] = failure;
    state.messages = { [creating]: message };
    if (entry) {
      state.errors = {
        [creating]: [{ resource: 'Team', code: 'unprocessable', field: 'data', message: entry }],
      };
    }
  });
  return held.run(['apply', '--yes']);
}

const DESIGN = `owner: acme
organization:
  teams:
    platform:
      parent: design
    design: {}
`;

test('an update under a parent whose creation failed is not attempted', async () => {
  const run = await applied(DESIGN, 500, 'boom');

  assert.deepEqual(
    run.writes.map((request) => `${request.method} ${request.path}`),
    [creating],
  );
  assert.match(run.stdout + run.stderr, /not attempted/u);
});

test('a name taken by a team the token cannot see is explained', async () => {
  const run = await applied(
    'owner: acme\norganization:\n  teams:\n    design: {}\n',
    422,
    'Validation Failed',
    'Name must be unique for this org',
  );
  const said = run.stdout + run.stderr;

  assert.match(said, /this token cannot see it, perhaps because it is secret/u);
  assert.match(said, /token of an organization owner/u);
  assert.match(said, /Name must be unique for this org/u);
});

test('another refusal of a team creation keeps only what GitHub said', async () => {
  const run = await applied(
    'owner: acme\norganization:\n  teams:\n    design: {}\n',
    422,
    'Validation Failed',
    'Name is too long',
  );

  assert.doesNotMatch(run.stdout + run.stderr, /cannot see it/u);
});

test('a new team whose key GitHub would rewrite is refused when the key is its name', () => {
  const [change] = planned({ 'design.v2': {} }, {});

  assert.equal(change?.blockedCode, 'declaration.invalid');
  assert.match(String(change?.blocked), /declare it under "design-v2"$/u);
});

test('a rename that would send such a key as the name is refused too', () => {
  const [change] = planned({ 'core.v2': { rename_from: ['platform'] } });

  assert.match(String(change?.blocked), /declare it under "core-v2"/u);
});

test('an existing team stored under its key is not refused for how the key is spelled', () => {
  const dotted: ExistingTeam = { ...platform, slug: 'design.v2', name: 'design.v2' };
  const [change] = planned({ 'design.v2': { description: 'New' } }, { 'design.v2': dotted });

  assert.equal(change?.operation, 'update');
  assert.equal(change?.blocked, undefined);
});

test('a name that leaves nothing to derive a slug from is not judged', () => {
  const changes = planned({ design: { name: '設計' }, '***': {} }, {});

  assert.deepEqual(
    changes.map((change) => change.blocked),
    [undefined, undefined],
  );
});
