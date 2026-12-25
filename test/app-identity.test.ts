/** The CLI run with the token of an app installation, which no user is behind. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

const BOT = 'octo-app[bot]';

function repository(extra: Partial<FakeRepository> = {}): FakeRepository {
  return { settings: {}, properties: {}, rulesets: [], ...extra };
}

function organization(extra: Partial<FakeOwner> = {}): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos: { alpha: repository({ settings: { has_wiki: true } }) },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...extra,
  };
}

const wikiOff = `version: 1
owners:
  acme:
    defaults: { features: { wiki: false } }
`;

function installed(
  config: string,
  owners: Record<string, FakeOwner>,
  viewer: string | undefined = BOT,
): Fixture {
  const target = fixture(config, owners);
  target.edit((state) => {
    state.installationToken = true;
    if (viewer !== undefined) state.viewer = viewer;
  });
  return target;
}

const output = (run: CliRun): string => run.stdout + run.stderr;

const changes = (run: CliRun): string[] =>
  run.writes.map((request) => `${request.method} ${request.path}`);

const lookups = (run: CliRun): number =>
  run.requests.filter((request) => request.path === '/graphql').length;

const savePlan = ['plan', '--out', 'plan.json', '--concurrency', '1'];
const applySaved = ['apply', '--plan', 'plan.json', '--yes', '--concurrency', '1'];

describe('the token of an app installation', { concurrency: true }, () => {
  test('plans and applies as the bot account, asked for once', async () => {
    const target = installed(wikiOff, { acme: organization() });

    const planned = await target.run(['plan']);
    assert.equal(planned.status, 1, output(planned));
    assert.deepEqual(changes(planned), []);
    assert.equal(lookups(planned), 1);

    const applied = await target.run(['apply', '--yes']);
    assert.equal(applied.status, 0, output(applied));
    assert.deepEqual(changes(applied), ['PATCH /repos/acme/alpha']);
    assert.equal(lookups(applied), 1);
  });

  test('a saved plan is applied by a later token of the same app', async () => {
    const target = installed(wikiOff, { acme: organization() });

    const saved = await target.run(savePlan);
    assert.equal(saved.status, 1, output(saved));
    const applied = await target.run(applySaved, undefined, {
      env: { GITHUB_TOKEN: 'a-later-token' },
    });

    assert.equal(applied.status, 0, output(applied));
    assert.deepEqual(changes(applied), ['PATCH /repos/acme/alpha']);
  });

  test('a saved plan is refused to the token of another app', async () => {
    const target = installed(wikiOff, { acme: organization() });

    await target.run(savePlan);
    target.edit((state) => {
      state.viewer = 'other-app[bot]';
    });
    const applied = await target.run([...applySaved, '--format', 'json']);

    assert.equal(applied.status, 2, output(applied));
    assert.match(applied.stdout, /plan\.actor-mismatch/);
    assert.deepEqual(changes(applied), []);
  });

  test('classifies the repositories', async () => {
    const config = `version: 1
owners:
  acme:
    classify:
      property: kind
      rules:
        - { type: other, when: { visibility: public } }
    types:
      other: { features: { wiki: true } }
`;
    const target = installed(config, { acme: organization() });

    const run = await target.run(['classify', '--apply', '--yes']);

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(changes(run), ['PATCH /orgs/acme/properties/values']);
  });

  const staffed = (): FakeOwner =>
    organization({
      admins: ['ana', 'luis'],
      members: ['eva'],
      teams: { core: { id: 1, name: 'core', members: { eva: 'member' } } },
    });

  test('removes a member', async () => {
    const target = installed(wikiOff, { acme: staffed() });
    const run = await target.run([
      'members',
      'remove',
      '--user',
      'eva',
      '--yes',
      '--allow-destructive',
    ]);

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(changes(run), ['DELETE /orgs/acme/memberships/eva']);
  });

  test('does not remove or convert an owner', async () => {
    const target = installed(wikiOff, { acme: staffed() });

    for (const action of ['remove', 'convert']) {
      const run = await target.run([
        'members',
        action,
        '--user',
        'ana',
        '--yes',
        '--allow-destructive',
      ]);

      assert.equal(run.status, 4, output(run));
      assert.match(run.stderr, /does not remove or convert owners/);
      assert.deepEqual(changes(run), []);
    }
  });

  test('plans what an unknown account would leave blocked', async () => {
    const config = `version: 1
owners:
  acme:
    organization:
      teams:
        core:
          membership: { authoritative: true, members: [ivo] }
    defaults:
      access: { users: { eva: none } }
`;
    const owner = organization({
      admins: ['ana'],
      teams: { core: { id: 1, name: 'core', members: { eva: 'member', ivo: 'member' } } },
      repos: { alpha: repository({ collaborators: { eva: 'admin' } }) },
    });
    const target = installed(config, { acme: owner });

    const run = await target.run(['apply', '--yes', '--allow-destructive']);

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(changes(run).sort(), [
      'DELETE /orgs/acme/teams/core/memberships/eva',
      'DELETE /repos/acme/alpha/collaborators/eva',
    ]);
  });

  test('an authoritative role does not have to name the bot account', async () => {
    const config = `version: 1
owners:
  acme:
    organization:
      roles:
        auditor: { authoritative: true, users: [ivo] }
`;
    const owner = organization({
      admins: ['ana'],
      roles: [{ id: 5, name: 'auditor', users: ['eva', 'ivo'], teams: [] }],
    });
    const target = installed(config, { acme: owner });

    const run = await target.run(['apply', '--yes', '--allow-destructive']);

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(changes(run), ['DELETE /orgs/acme/organization-roles/users/eva/5']);
  });

  const personal = (): Record<string, FakeOwner> => ({
    solo: organization({
      kind: 'user',
      repos: {
        open: repository(),
        closed: repository({ settings: { private: true, visibility: 'private' } }),
      },
    }),
    other: organization({ kind: 'user', repos: { elsewhere: repository() } }),
  });
  const described = `owner: solo
audit: { require_type: false, require_description: { visibility: private } }
`;

  test('lists the private repositories the installation covers, of that account only', async () => {
    const target = installed(described, personal());

    const run = await target.run(['audit']);

    assert.equal(run.status, 1, output(run));
    assert.match(run.stdout, /closed\s+no description/);
    assert.doesNotMatch(output(run), /elsewhere|only public repositories/);
  });

  test('a refused listing is not read as an account without repositories', async () => {
    const target = installed(described, personal());
    target.edit((state) => {
      state.failures['GET /installation/repositories'] = 403;
    });

    const run = await target.run(['audit']);

    assert.equal(run.status, 3, output(run));
  });

  for (const [name, viewer] of [
    ['GraphQL refuses to name the account', undefined],
    ['the account named is not a bot', 'someone'],
  ] as const) {
    test(`when ${name}, it only reads`, async () => {
      const target = installed(wikiOff, { acme: organization() }, viewer ?? '');
      if (viewer === undefined) {
        target.edit((state) => {
          delete state.viewer;
        });
      }

      const planned = await target.run(['plan']);
      assert.equal(planned.status, 1, output(planned));

      for (const args of [['apply', '--yes'], savePlan]) {
        const run = await target.run(args);

        assert.notEqual(run.status, 0, output(run));
        assert.deepEqual(changes(run), []);
      }
    });
  }
});
