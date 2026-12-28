/** Refusing a request whose path would resolve to another one. */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { readFailure } from '../src/resources/diagnostics.js';
import { createClient } from '../src/transports/rest.js';
import { fixture } from './support/cli-harness.js';

/** The URLs a client sends, with `fetch` answering each with an empty object. */
function sent(context: TestContext): string[] {
  const urls: string[] = [];
  context.mock.method(globalThis, 'fetch', async (input: unknown) => {
    urls.push(String(input));
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  });
  return urls;
}

const refused = (parameter: string) => (error: Error) => {
  assert.equal(error.name, 'RequestPathError');
  assert.match(error.message, /^Not sent: (GET|PUT|PATCH|DELETE) .+ would reach another address/);
  assert.ok(error.message.includes(parameter), error.message);
  return true;
};

test('a parameter that is a dot segment is refused for every method', async (context) => {
  const urls = sent(context);
  const octokit = createClient('token');
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
    for (const name of ['.', '..']) {
      await assert.rejects(
        octokit.request(`${method} /repos/{owner}/{repo}/labels/{name}`, {
          owner: 'acme',
          repo: 'thing',
          name,
        }),
        refused(`"name" is "." or ".."`),
      );
    }
  }
  await assert.rejects(
    octokit.paginate('GET /orgs/{org}/members', { org: '..' }),
    refused('GET /orgs/../members would'),
  );
  assert.deepEqual(urls, []);
});

test('a dot segment written into a route is refused, encoded or not', async (context) => {
  const urls = sent(context);
  const octokit = createClient('token');
  for (const segment of ['..', '%2e%2e', '%2E%2E', '.%2e', '%2e']) {
    const route: string = `DELETE /repos/acme/thing/labels/${segment}`;
    await assert.rejects(octokit.request(route), refused('a part of its path'));
    const reserved: string = 'GET /repos/acme/thing/contents/{+path}';
    await assert.rejects(octokit.request(reserved, { path: segment }), refused('"path"'));
  }
  assert.deepEqual(urls, []);
});

test('names that only look like dot segments are sent as written', async (context) => {
  const urls = sent(context);
  const octokit = createClient('token');
  for (const name of ['%2e%2e', '...', '.github', 'a/../b', 'v1..v2', 'what?#']) {
    await octokit.request('GET /repos/{owner}/{repo}/labels/{name}', {
      owner: 'acme',
      repo: 'thing',
      name,
      per_page: 1,
    });
  }
  await octokit.request('GET https://api.github.com/repositories/1/labels?page=2');
  const root = 'https://api.github.com/repos/acme/thing/labels';
  assert.deepEqual(urls, [
    `${root}/%252e%252e?per_page=1`,
    `${root}/...?per_page=1`,
    `${root}/.github?per_page=1`,
    `${root}/a%2F..%2Fb?per_page=1`,
    `${root}/v1..v2?per_page=1`,
    `${root}/what%3F%23?per_page=1`,
    'https://api.github.com/repositories/1/labels?page=2',
  ]);
});

test('a refused read says why', async (context) => {
  sent(context);
  const error = await createClient('token')
    .request('GET /repos/{owner}/{repo}/branches/{branch}', {
      owner: 'acme',
      repo: 'thing',
      branch: '..',
    })
    .then(
      () => undefined,
      (thrown: unknown) => thrown,
    );

  const failure = readFailure(error);

  assert.equal(failure.code, 'read.failed');
  assert.match(failure.reason, /would reach another address, because "branch"/);
});

/** Load a configuration of one owner, whose block is indented under it. */
function load(block: string): ReturnType<typeof loadConfig> {
  const folder = mkdtempSync(join(tmpdir(), 'octoform-segment-'));
  const path = join(folder, 'octoform.yml');
  writeFileSync(path, `version: 1\nowners:\n  acme:\n${block.replace(/^/gm, '    ')}\n`, 'utf8');
  try {
    return loadConfig(path);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const NAMED: ReadonlyArray<readonly [string, (name: string) => string]> = [
  ['defaults.environments[0].name', (n) => `defaults: { environments: [{ name: "${n}" }] }`],
  [
    'defaults.environments[0].reviewers[0]',
    (n) => `defaults: { environments: [{ name: live, reviewers: ["${n}"] }] }`,
  ],
  ['defaults.labels[0].name', (n) => `defaults: { labels: [{ name: "${n}" }] }`],
  [
    'defaults.labels[0].rename_from[0]',
    (n) => `defaults: { labels: [{ name: bug, rename_from: ["${n}"] }] }`,
  ],
  [
    'defaults.branch_protection[0].branch',
    (n) => `defaults: { branch_protection: [{ branch: "${n}" }] }`,
  ],
  ['defaults.default_branch.name', (n) => `defaults: { default_branch: { name: "${n}" } }`],
  ['defaults.ensure_branches[0]', (n) => `defaults: { ensure_branches: ["${n}"] }`],
  ['defaults.access.users', (n) => `defaults: { access: { users: { "${n}": read } } }`],
  ['defaults.access.teams', (n) => `defaults: { access: { teams: { "${n}": read } } }`],
  ['repos', (n) => `repos: { "${n}": {} }`],
  ['organization.teams', (n) => `organization: { teams: { "${n}": {} } }`],
  [
    'organization.teams.core.parent',
    (n) => `organization: { teams: { core: { parent: "${n}" } } }`,
  ],
  [
    'organization.teams.core.membership.members[0]',
    (n) => `organization: { teams: { core: { membership: { members: ["${n}"] } } } }`,
  ],
  [
    'organization.properties',
    (n) => `organization: { properties: { "${n}": { value_type: string } } }`,
  ],
  [
    'organization.actions.repositories[0]',
    (n) => `organization: { actions: { enabled_repositories: selected, repositories: ["${n}"] } }`,
  ],
  [
    'organization.actions.variables.NAME',
    (n) =>
      `organization: { actions: { variables: { NAME: { value: a, visibility: selected, repositories: ["${n}"] } } } }`,
  ],
];

test('a name that is "." or ".." is refused where it would be part of an address', () => {
  for (const [key, block] of NAMED) {
    for (const name of ['.', '..']) {
      assert.throws(
        () => load(block(name)),
        (error: Error) => {
          assert.ok(error.message.includes(`"owners.acme.${key}"`), error.message);
          assert.match(error.message, /"\.\.?"/);
          return true;
        },
        `${key} ${name}`,
      );
    }
    assert.doesNotThrow(() => load(block('.github')), key);
  }
});

const PATHS: ReadonlyArray<readonly [string, (path: string) => string]> = [
  ['defaults.files[0].path', (p) => `defaults: { files: [{ path: "${p}" }] }`],
  [
    'classify.rules[0].when.file_exists',
    (p) => `classify: { property: kind, rules: [{ when: { file_exists: "${p}" }, type: a }] }`,
  ],
];

test('a file path with a "." or ".." segment is refused, and any other is kept', () => {
  for (const [key, block] of PATHS) {
    for (const path of ['.', '..', './a', 'a/./b', 'a/../b', '../a', 'a/..']) {
      assert.throws(
        () => load(block(path)),
        (error: Error) =>
          error.message.includes(`"owners.acme.${key}" must not have "." or ".." in it`),
        `${key} ${path}`,
      );
    }
    for (const path of ['.github/workflows/ci.yml', 'a..b', 'docs/.../x', '.editorconfig']) {
      assert.doesNotThrow(() => load(block(path)), path);
    }
  }
});

test('a repository of a required workflow cannot be a dot segment', () => {
  const block = (repository: string) =>
    `defaults: { rulesets: [{ name: a, required_workflows: [{ path: ci.yml, repository: "${repository}" }] }] }`;
  assert.throws(() => load(block('acme/..')), /repository" must not have "\." or "\.\." in it/);
  assert.doesNotThrow(() => load(block('acme/.github')));
});

test('plan refuses a configuration that names an environment ".." before asking anything', async () => {
  const github = fixture(
    'version: 1\nowners:\n  acme:\n    defaults:\n      environments: [{ name: "..", wait_minutes: 5 }]\n',
    {},
  );

  const result = await github.run(['plan'], '', {});

  assert.equal(result.status, 2, result.stdout);
  assert.deepEqual(result.requests, []);
  assert.match(result.stderr, /environments\[0\]\.name" must not be "\." or "\.\."/);
});
