/** What each reader answers when GitHub answers long, oddly or not at all. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../src/config/sentinels.js';
import {
  authenticatedLogin,
  detectLimits,
  getRepoDetail,
  readPropertyValues,
  readRepoFile,
} from '../src/github/client.js';
import { readOrganizationRoles } from '../src/resources/roles/read.js';
import { applyRepoChanges } from '../src/github/apply.js';
import type { Change, PolicySet } from '../src/types/index.js';

interface Reply {
  status?: number;
  data?: unknown;
  next?: string;
}

/** A real client over scripted answers, keyed by path and, past page one, `?page=n`. */
function client(replies: Record<string, Reply>): Octokit {
  return new Octokit({
    auth: 'token',
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    request: {
      fetch: async (input: string) => {
        const url = new URL(input);
        const page = url.searchParams.get('page');
        const path = decodeURIComponent(url.pathname) + (page ? `?page=${page}` : '');
        const reply = replies[path] ?? { status: 404, data: { message: 'Not Found' } };
        const response = new Response(JSON.stringify(reply.data ?? {}), {
          status: reply.status ?? 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            ...(reply.next ? { link: `<https://api.github.com${reply.next}>; rel="next"` } : {}),
          },
        });
        return Object.defineProperty(response, 'url', { value: url.href });
      },
    },
  });
}

const base = {
  name: 'thing',
  visibility: 'public' as const,
  archived: false,
  default_branch: 'main',
  description: null,
  homepage: null,
  topics: [],
};

const root = '/repos/acme/thing';

function detailOf(replies: Record<string, Reply>, policy: PolicySet) {
  return getRepoDetail(
    client({ [root]: { data: { name: 'thing' } }, ...replies }),
    'acme',
    base,
    policy,
  );
}

const environments: PolicySet = { environments: [{ name: 'b' }] };

function environment(name: string, extra: Record<string, unknown> = {}) {
  return { name, protection_rules: [], deployment_branch_policy: null, ...extra };
}

test('environments are read across pages with what an update has to keep', async () => {
  const detail = await detailOf(
    {
      [`${root}/environments`]: {
        data: { total_count: 2, environments: [environment('a')] },
        next: `${root}/environments?page=2`,
      },
      [`${root}/environments?page=2`]: {
        data: {
          total_count: 2,
          environments: [
            environment('b', { protection_rules: [{ type: 'wait_timer', wait_timer: 5 }] }),
          ],
        },
      },
    },
    environments,
  );
  assert.deepEqual(
    detail.structure?.environments?.map((entry) => entry.name),
    ['a', 'b'],
  );
  assert.deepEqual(detail.structure?.environments?.[1]?.protection, {
    wait_timer: 5,
    prevent_self_review: false,
    deployment_branch_policy: null,
  });
});

test('environment protection GitHub did not describe is unreadable', async () => {
  const detail = await detailOf(
    { [`${root}/environments`]: { data: { total_count: 1, environments: [{ name: 'b' }] } } },
    environments,
  );
  assert.equal(detail.structure?.environments?.[0]?.protection, UNREADABLE);
});

test('a listing without its expected key is unreadable, not empty', async () => {
  for (const data of [{}, { total_count: 0 }]) {
    const detail = await detailOf({ [`${root}/environments`]: { data } }, environments);
    assert.equal(detail.structure?.environments, undefined);
  }
  const roles = await readOrganizationRoles(
    client({ '/orgs/acme/organization-roles': { data: {} } }),
    'acme',
    [],
  );
  assert.equal(roles, undefined);
  const values = await detailOf(
    { [`${root}/properties/values`]: { data: {} } },
    { properties: { tier: 'gold' } },
  );
  assert.equal(values.structure?.propertyValues, undefined);
});

test('rulesets are read across pages', async () => {
  const stored = (id: number) => ({ data: { id, name: `r${id}`, rules: [] } });
  const detail = await detailOf(
    {
      [`${root}/rulesets`]: { data: [{ id: 1, name: 'r1' }], next: `${root}/rulesets?page=2` },
      [`${root}/rulesets?page=2`]: { data: [{ id: 2, name: 'r2' }] },
      [`${root}/rulesets/1`]: stored(1),
      [`${root}/rulesets/2`]: stored(2),
    },
    { rulesets: [{ name: 'r2', target_branches: ['main'] }] },
  );
  assert.deepEqual(
    detail.structure?.rulesets?.map((ruleset) => ruleset.name),
    ['r1', 'r2'],
  );
});

test('a collaborator or team without a usable level is kept as unreadable', async () => {
  const detail = await detailOf(
    {
      [`${root}/collaborators`]: { data: [{ login: 'ana' }] },
      [`${root}/invitations`]: { data: [] },
      [`${root}/teams`]: { data: [{ slug: 'core' }] },
    },
    { access: { users: { ana: 'read' }, teams: { core: 'read' } } },
  );
  assert.equal(detail.structure?.collaborators?.ana, UNREADABLE);
  assert.equal(detail.structure?.teamAccess?.core, UNREADABLE);
});

test('a team entry without an access source is a grant on the repository', async () => {
  const detail = await detailOf(
    {
      [`${root}/teams`]: {
        data: [
          { slug: 'old', permission: 'pull' },
          { slug: 'own', permission: 'pull', access_source: 'direct' },
          { slug: 'role', permission: 'pull', access_source: 'organization' },
          { slug: 'wide', permission: 'pull', access_source: 'enterprise' },
        ],
      },
    },
    { access: { teams: { old: 'none' } } },
  );
  assert.deepEqual(detail.structure?.inheritedTeamAccess, {
    role: 'organization',
    wide: 'enterprise',
  });
});

const workflows = `${root}/contents/.github/workflows`;
const listing = {
  data: ['a', 'b'].map((name) => ({
    name: `${name}.yml`,
    path: `.github/workflows/${name}.yml`,
    type: 'file',
  })),
};
const uploading = {
  data: { content: Buffer.from('github/codeql-action/analyze').toString('base64') },
};
const scanning: PolicySet = { security: { code_scanning_default_setup: true } };

test('one unreadable workflow leaves the answer unknown unless another proves a match', async () => {
  for (const broken of [{ status: 500 }, { data: {} }]) {
    const unknown = await detailOf(
      {
        [workflows]: listing,
        [`${workflows}/a.yml`]: broken,
        [`${workflows}/b.yml`]: { data: { content: '' } },
      },
      scanning,
    );
    assert.equal(unknown.structure?.workflowsUploadingCodeScanning, undefined);

    const proven = await detailOf(
      { [workflows]: listing, [`${workflows}/a.yml`]: broken, [`${workflows}/b.yml`]: uploading },
      scanning,
    );
    assert.deepEqual(proven.structure?.workflowsUploadingCodeScanning, ['.github/workflows/b.yml']);
  }
});

test('code scanning answered without a state is unreadable', async () => {
  const detail = await detailOf(
    { [`${root}/code-scanning/default-setup`]: { data: {} } },
    scanning,
  );
  assert.equal(detail.settings['security.code_scanning_default_setup'], UNREADABLE);
});

test('property values that are refused are not read as none', async () => {
  for (const status of [403, 404]) {
    const octokit = client({ '/orgs/acme/properties/values': { status } });
    assert.equal(await readPropertyValues(octokit, 'acme', 'kind'), undefined);
  }
});

test('only a 404 means a file is absent', async () => {
  const path = `${root}/contents/package.json`;
  assert.equal(await readRepoFile(client({}), 'acme', 'thing', 'package.json'), null);
  for (const reply of [
    { status: 500 },
    { data: [] },
    { data: { content: '', encoding: 'none' } },
  ]) {
    await assert.rejects(
      readRepoFile(client({ [path]: reply }), 'acme', 'thing', 'package.json'),
      /could not read/,
    );
  }
});

test('the actor is unknown only for a token that cannot have one', async () => {
  const refused = (status: number, message: string) =>
    client({ '/user': { status, data: { message } } });
  assert.equal(
    await authenticatedLogin(refused(403, 'Resource not accessible by integration')),
    undefined,
  );
  await assert.rejects(authenticatedLogin(refused(403, 'API rate limit exceeded')));
  await assert.rejects(authenticatedLogin(refused(500, 'boom')));
  await assert.rejects(authenticatedLogin(refused(401, 'Bad credentials')));
});

test('only an answer proves organisation rulesets, and only a refusal disproves them', async () => {
  for (const [status, expected] of [
    [200, true],
    [403, false],
    [500, null],
    [404, null],
  ] as const) {
    const octokit = client({ '/orgs/acme/rulesets': { status, data: [] } });
    assert.equal((await detectLimits(octokit, 'acme', 'org')).orgRulesets, expected);
  }
});

test('a reviewer that does not exist is told apart from one that could not be read', async () => {
  const change: Change = {
    id: 'acme/thing#environments.npm',
    owner: 'acme',
    repo: 'thing',
    key: 'environments.npm',
    operation: 'create',
    risk: 'sensitive',
    prerequisites: [],
    from: null,
    to: 'reviewers: ana',
    payload: { environment: { name: 'npm', reviewers: ['ana'] } },
  };
  const failure = async (status: number): Promise<string> => {
    const [result] = await applyRepoChanges(client({ '/users/ana': { status } }), 'acme', 'thing', [
      change,
    ]);
    return result?.error ?? '';
  };
  assert.match(await failure(404), /no GitHub user/);
  assert.match(await failure(502), /could not read.*502/);
});
