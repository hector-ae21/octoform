/** The commands that only read, held to sending nothing that changes anything. */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRequest } from './support/fake-github.js';

/** Every command below has something here that it could be tempted to write. */
const config = `version: 1
owners:
  acme:
    classify:
      property: kind
      rules: [{ type: lib, when: { visibility: public } }]
    types: { lib: { features: { wiki: false, sponsorships: true } } }
    defaults: { features: { issues: false } }
    organization:
      teams: { platform: { membership: { members: [marta] } } }
`;

const organization = (): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: {
    alpha: {
      settings: { has_wiki: true, has_issues: true },
      properties: { kind: 'lib' },
      rulesets: [],
    },
    beta: {
      settings: { has_wiki: true, private: true, visibility: 'private' },
      properties: {},
      rulesets: [],
    },
  },
  properties: { kind: { value_type: 'single_select', allowed_values: ['lib'] } },
  rulesets: [],
  teams: {},
  roles: [],
  admins: ['admin'],
});

const target = (): Fixture => fixture(config, { acme: organization() });

/** A GraphQL query reads; a mutation, and any request that is not a `GET`, writes. */
function isWrite(request: FakeRequest): boolean {
  if (request.method === 'GET') return false;
  if (request.path !== '/graphql') return true;
  return !/^\s*query\b/u.test((request.body as { query: string }).query);
}

const readOnly: Array<{ name: string; args: string[] }> = [
  { name: 'inspect capabilities', args: ['inspect', 'capabilities', '--repo', 'beta'] },
  { name: 'inspect members', args: ['inspect', 'members'] },
  { name: 'inspect apps', args: ['inspect', 'apps'] },
  { name: 'audit', args: ['audit'] },
  { name: 'plan', args: ['plan'] },
  { name: 'classify without --apply', args: ['classify'] },
];

describe('commands that only read', { concurrency: true }, () => {
  for (const { name, args } of readOnly) {
    test(`${name} sends no write request`, async () => {
      const run = await target().run(args);

      assert.ok([0, 1].includes(run.status), run.stdout + run.stderr);
      assert.ok(run.requests.length > 0);
      assert.deepEqual(run.requests.filter(isWrite), []);
    });
  }

  test('the same configuration makes apply send write requests', async () => {
    const run = await target().run(['apply', '--yes']);

    assert.ok(run.requests.some(isWrite), run.stdout + run.stderr);
  });
});
