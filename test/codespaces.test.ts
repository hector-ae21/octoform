/** Declaring, planning and applying the Codespaces secrets of repositories and organizations. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeSecret } from './support/fake-github.js';
import { opened } from './support/secret-keys.js';

const VALUE = 'codespaces-secret-value';
const ENVIRONMENT = { OCTOFORM_SECRET_REGISTRY: VALUE };

const stored = (name: string): FakeSecret => ({
  name,
  updated_at: '2019-01-01T00:00:00Z',
  encrypted_value: 'untouched',
  key_id: 'old',
});

const config = `version: 1
owners:
  acme:
    organization:
      codespaces:
        secrets:
          SHARED: { from_env: OCTOFORM_SECRET_REGISTRY, visibility: selected, repositories: [api] }
    defaults:
      codespaces:
        secrets:
          FRESH: { from_env: OCTOFORM_SECRET_REGISTRY }
          STALE: { from_env: OCTOFORM_SECRET_REGISTRY, updated_since: 2020-06-01 }
          GONE: { mode: absent }
`;

const account = (kind: FakeOwner['kind'] = 'org'): Fixture =>
  fixture(config, {
    acme: {
      id: 11,
      kind,
      settings: {},
      repos: {
        api: {
          settings: {},
          properties: {},
          rulesets: [],
          codespacesSecrets: ['STALE', 'GONE', 'OTHER'].map(stored),
        },
      },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });

const run = (github: Fixture, args: string[], env: NodeJS.ProcessEnv = ENVIRONMENT) =>
  github.run(args, '', { env });

const written = (result: CliRun): string[] =>
  result.writes.map((request) => `${request.method} ${request.path}`);

const REPOSITORY = [
  'PUT /repos/acme/api/codespaces/secrets/FRESH',
  'PUT /repos/acme/api/codespaces/secrets/STALE',
  'DELETE /repos/acme/api/codespaces/secrets/GONE',
];

test('Codespaces secrets are created, rotated and removed, and then nothing is left', async () => {
  const github = account();
  const result = await run(github, ['apply', '--yes', '--allow-destructive']);

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(
    written(result).sort(),
    [...[...REPOSITORY].sort(), 'PUT /orgs/acme/codespaces/secrets/SHARED'].sort(),
  );
  assert.ok(!(result.stdout + result.stderr).includes(VALUE));
  const fresh = github
    .state()
    .owners.acme?.repos.api?.codespacesSecrets?.find((secret) => secret.name === 'FRESH');
  assert.equal(fresh && (await opened(fresh)), VALUE);

  const again = await run(github, ['plan']);
  assert.equal(again.status, 0, again.stdout + again.stderr);
});

test('a personal account keeps its repository secrets, and has no organization ones', async () => {
  const result = await run(account('user'), ['plan', '--format', 'json']);
  const [owner] = (
    JSON.parse(result.stdout) as {
      owners: Array<{
        result: {
          changes: Array<{ key: string }>;
          blocked: Array<{ key: string; blockedCode: string }>;
        };
      }>;
    }
  ).owners;

  assert.equal(owner?.result.changes.length, 3);
  assert.deepEqual(
    owner?.result.blocked.map(({ key, blockedCode }) => [key, blockedCode]),
    [['organization.codespaces.secrets.SHARED', 'unsupported.owner-kind']],
  );
});

test('a value that is not set blocks its change and sends nothing', async () => {
  const result = await run(account(), ['apply', '--yes', '--allow-destructive'], {});

  assert.equal(result.status, 4, result.stdout + result.stderr);
  assert.deepEqual(written(result), ['DELETE /repos/acme/api/codespaces/secrets/GONE']);
});

test('a listing that is refused blocks every change of its collection', async () => {
  const github = account();
  github.edit((state) => {
    state.failures = {
      'GET /repos/acme/api/codespaces/secrets': 403,
      'GET /orgs/acme/codespaces/secrets': 403,
    };
  });
  const result = await run(github, ['apply', '--yes', '--allow-destructive']);

  assert.equal(result.status, 4, result.stdout + result.stderr);
  assert.deepEqual(result.writes, []);
});

for (const [declared, problem] of [
  [
    'organization: { codespaces: { secrets: { A: { from_env: OCTOFORM_SECRET_A, visibility: selected } } } }',
    /without "repositories"/u,
  ],
  [
    'organization: { codespaces: { secrets: { A: { from_env: OCTOFORM_SECRET_A, visibility: selected, repositories: [api, API] } } } }',
    /organization\.codespaces\.secrets\.A\.repositories/u,
  ],
  ['defaults: { codespaces: { secrets: { A: { from_env: HOME } } } }', /OCTOFORM_SECRET_/u],
  ['defaults: { codespaces: { prebuilds: true } }', /prebuilds/u],
] as const) {
  test(`${declared} is refused when it loads`, () => {
    const path = join(mkdtempSync(join(tmpdir(), 'octoform-codespaces-')), 'octoform.yml');
    writeFileSync(path, `version: 1\nowners:\n  acme:\n    ${declared}\n`, 'utf8');

    assert.throws(() => loadConfig(path), problem);
  });
}
