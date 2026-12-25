/** The codes of blocked and warned changes, and why a read failed. */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { Octokit } from '@octokit/rest';
import { BLOCKED_CODES, WARNING_CODES } from '../src/cli-contract.js';
import { UNREADABLE } from '../src/config/sentinels.js';
import { planOrganization } from '../src/core/organization.js';
import { planRepo } from '../src/core/plan.js';
import { capability } from '../src/github/capabilities.js';
import { getRepoDetail } from '../src/github/client.js';
import { applyRepository, applyResources, observeResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import { applyResilience } from '../src/transports/resilience.js';
import { fixture } from './support/cli-harness.js';
import { REPOSITORY, stubClient } from './support/resource-stubs.js';
import type {
  BlockedCode,
  Change,
  OrganizationPolicy,
  OrganizationState,
  PlanOptions,
  PolicySet,
  RepoDetail,
  WarningCode,
} from '../src/types/index.js';
import { publicKeyLine } from './support/public-keys.js';

const OPTIONS: PlanOptions = {
  rulesetCapability: capability('supported', 'public', 'resource-state'),
  ownerKind: 'org',
  actor: 'ana',
};

function repositoryPlan(
  policy: PolicySet,
  target: Partial<RepoDetail> = {},
  options: Partial<PlanOptions> = {},
): Change[] {
  return planRepo('acme', { ...REPOSITORY, ...target }, policy, { ...OPTIONS, ...options });
}

function organizationPlan(
  policy: OrganizationPolicy,
  observed: OrganizationState = {},
  kind: 'org' | 'user' = 'org',
): Change[] {
  return planOrganization('acme', kind, observed, policy, 'ana');
}

const BLOCKED: Array<[BlockedCode, () => Change[]]> = [
  ['read.incomplete', () => repositoryPlan({ labels: [{ name: 'bug', color: 'ff0000' }] })],
  [
    'unsupported.owner-kind',
    () => organizationPlan({ teams: { core: { privacy: 'closed' } } }, {}, 'user'),
  ],
  [
    'unsupported.plan',
    () =>
      repositoryPlan(
        { rulesets: [{ name: 'main', target_branches: ['main'] }] },
        { visibility: 'private' },
        { rulesetCapability: capability('forbidden', 'the plan', 'permission') },
      ),
  ],
  ['unsupported.visibility', () => repositoryPlan({ actions: { access_level: 'organization' } })],
  ['unsupported.setting', () => repositoryPlan({ features: { issues: true } }, { settings: {} })],
  [
    'unsupported.enforced',
    () =>
      repositoryPlan(
        { security: { immutable_releases: false } },
        {
          settings: { 'security.immutable_releases': true },
          enforced: { 'security.immutable_releases': 'acme enforces immutable releases' },
        },
      ),
  ],
  [
    'declaration.missing',
    () =>
      repositoryPlan({ repo: { name: 'other' } }, { settings: { 'repo.name': REPOSITORY.name } }),
  ],
  ['declaration.invalid', () => organizationPlan({ roles: { auditor: { authoritative: true } } })],
  [
    'guard.lockout',
    () =>
      organizationPlan(
        { teams: { core: { membership: { authoritative: true, members: ['luis'] } } } },
        {
          teams: {
            core: {
              id: 1,
              slug: 'core',
              name: 'core',
              description: null,
              privacy: 'closed',
              notifications: true,
              parent: null,
              members: { active: {}, pending: {} },
            },
          },
        },
      ),
  ],
  [
    'guard.actor-unknown',
    () =>
      repositoryPlan(
        { access: { users: { eli: 'none' } } },
        { structure: { collaborators: { eli: 'admin' }, invitations: {} } },
        { actor: undefined },
      ),
  ],
  [
    'reference.not-found',
    () =>
      repositoryPlan(
        { branch_protection: [{ branch: 'gone', enforce_admins: true }] },
        { structure: { branchProtection: {} } },
      ),
  ],
  [
    'dependency.blocked',
    () =>
      repositoryPlan(
        {
          environments: [{ name: 'production', reviewers: ['dana'], variables: { REGION: 'eu' } }],
        },
        {
          structure: {
            environments: [],
            environmentReferences: {
              users: { dana: { problem: 'cannot resolve reviewer "dana"' } },
              teams: {},
              apps: {},
            },
          },
        },
      ).slice(1),
  ],
  [
    'conflict.current-name',
    () => repositoryPlan({ default_branch: { name: 'trunk', rename_from: ['master'] } }),
  ],
  [
    'conflict.state',
    () =>
      repositoryPlan(
        { default_branch: { name: 'trunk', rename_from: ['main'] } },
        { default_branch: '' },
      ),
  ],
];

for (const [code, plan] of BLOCKED) {
  test(`a change blocked with ${code} carries the code beside its text`, () => {
    const [change] = plan();

    assert.ok(change?.blocked, 'nothing was blocked');
    assert.equal(change.blockedCode, code);
  });
}

const written = (read_only: boolean) => ({
  title: 'Build',
  key: publicKeyLine('ssh-ed25519', 9),
  read_only,
});

const WARNED: Array<[WarningCode, () => Change[]]> = [
  [
    'read.incomplete',
    () => repositoryPlan({ default_branch: { name: 'trunk', rename_from: ['main'] } }),
  ],
  [
    'removal.contents',
    () =>
      repositoryPlan(
        { labels: [{ name: 'bug', mode: 'absent' }] },
        {
          structure: {
            labels: { bug: { name: 'bug', color: 'ff0000', description: null, default: false } },
          },
        },
      ),
  ],
  [
    'rename.configuration',
    () =>
      repositoryPlan(
        { repo: { name: 'other', rename_from: [REPOSITORY.name] } },
        { settings: { 'repo.name': REPOSITORY.name } },
      ),
  ],
  [
    'rename.preserved',
    () =>
      repositoryPlan(
        { labels: [{ name: 'defect', rename_from: ['bug'] }] },
        {
          structure: {
            labels: { bug: { name: 'bug', color: 'ff0000', description: null, default: false } },
          },
        },
      ),
  ],
  [
    'workflow.affected',
    () =>
      repositoryPlan(
        { default_branch: { name: 'trunk', rename_from: ['main'] } },
        { structure: { workflowsNamingDefaultBranch: ['.github/workflows/ci.yml'] } },
      ),
  ],
  ...(
    [
      ['webhook.plain-http', 'http://hook.example.com/'],
      ['webhook.unverified-tls', 'https://hook.example.com/'],
    ] as const
  ).map(([code, url]): [WarningCode, () => Change[]] => [
    code,
    () =>
      repositoryPlan(
        { webhooks: [{ url, events: ['push'], insecure_ssl: true }] },
        { structure: { webhooks: [] } },
      ),
  ]),
  [
    'pages.may-be-public',
    () =>
      repositoryPlan(
        { pages: { build: 'workflow' } },
        { visibility: 'private', structure: { pages: false } },
      ),
  ],
  [
    'pages.no-certificate',
    () =>
      repositoryPlan(
        { pages: { https_enforced: true } },
        { structure: { pages: { cname: 'docs.example.com' } } },
      ),
  ],
  [
    'deploy-key.writes',
    () => repositoryPlan({ deploy_keys: [written(false)] }, { structure: { deployKeys: [] } }),
  ],
  [
    'deploy-key.replaced',
    () =>
      repositoryPlan(
        { deploy_keys: [written(true)] },
        {
          structure: {
            deployKeys: [{ id: 1, body: { ...written(true), title: 'Old' } }],
          },
        },
      ),
  ],
  [
    'change.irreversible',
    () =>
      repositoryPlan(
        { repo: { visibility: 'private' } },
        { settings: { 'repo.visibility': 'internal' }, visibility: 'internal' },
      ),
  ],
];

for (const [code, plan] of WARNED) {
  test(`a change warned with ${code} carries the code beside its text`, () => {
    const [change] = plan();

    assert.ok(change?.warning, 'nothing was warned about');
    assert.equal(change.warningCode, code);
  });
}

test('a change not attempted because another failed says so with a code', async () => {
  const changes = repositoryPlan(
    { default_branch: { name: 'trunk', rename_from: ['main'] }, files: [] },
    {},
  );
  const [rename] = changes;
  assert.ok(rename);
  const waiting: Change = {
    ...rename,
    id: 'acme/thing#ensure_branches.develop',
    key: 'ensure_branches.develop',
    prerequisites: [rename.id],
  };

  const results = await applyRepository(
    RESOURCES,
    { octokit: stubClient({}, true).octokit, owner: 'acme' },
    'thing',
    [rename, waiting],
  );

  assert.equal(results[1]?.outcome, 'blocked');
  assert.equal(results[1]?.blockedCode, 'dependency.failed');
});

test('a change whose value is not in the environment says so with a code', async () => {
  const changes = repositoryPlan(
    { actions: { secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_NEVER_SET' } } } },
    { structure: { actionsSecrets: [] } },
  );
  const client = stubClient();

  const [result] = await applyRepository(
    RESOURCES,
    { octokit: client.octokit, owner: 'acme' },
    'thing',
    changes,
  );

  assert.equal(result?.outcome, 'blocked');
  assert.equal(result?.blockedCode, 'secret.unavailable');
  assert.deepEqual(client.calls, []);
});

/** Every change and outcome anywhere in a document. */
function changesIn(value: unknown): Array<Record<string, unknown>> {
  if (value === null || typeof value !== 'object') return [];
  const held = value as Record<string, unknown>;
  const own = typeof held.key === 'string' && 'prerequisites' in held ? [held] : [];
  return [...own, ...Object.values(held).flatMap(changesIn)];
}

test('every blocked change and warning of the goldens has a listed code', () => {
  const root = resolve('test/golden');
  let seen = 0;
  for (const directory of readdirSync(root)) {
    for (const file of readdirSync(join(root, directory))) {
      if (!file.endsWith('.json')) continue;
      const document = JSON.parse(readFileSync(join(root, directory, file), 'utf8')) as unknown;
      for (const change of changesIn(document)) {
        const at = `${directory}/${file} ${String(change.key)}`;
        const stopped = change.blocked !== undefined || change.outcome === 'blocked';
        assert.equal(change.blockedCode !== undefined, stopped, at);
        assert.equal(change.warningCode !== undefined, change.warning !== undefined, at);
        if (change.blockedCode !== undefined) {
          seen += 1;
          assert.ok((change.blockedCode as string) in BLOCKED_CODES, at);
        }
        if (change.warningCode !== undefined) {
          assert.ok((change.warningCode as string) in WARNING_CODES, at);
        }
      }
    }
  }
  assert.ok(seen > 0);
});

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.ts') && entry.name !== 'cli-contract.ts' ? [path] : [];
  });
}

test('no listed code is left unused', () => {
  const written = sources(resolve('src'))
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n');

  for (const code of new Set([...Object.keys(BLOCKED_CODES), ...Object.keys(WARNING_CODES)])) {
    assert.ok(written.includes(`'${code}'`), code);
  }
});

type Failure = 403 | 404 | 500 | 'offline';

const EXPECTED: Array<[Failure, BlockedCode, string, number]> = [
  [403, 'read.forbidden', 'GitHub answered 403 (Resource not accessible)', 1],
  [404, 'read.not-found', 'GitHub answered 404 (Resource not accessible)', 1],
  [500, 'read.failed', 'GitHub answered 500 (Resource not accessible)', 4],
  ['offline', 'read.failed', 'GitHub could not be reached', 4],
];

/**
 * A client where one path fails and every other answers with what it was given
 * or an empty object, with the resilience of a real one and no waiting.
 */
function failingClient(
  path: string,
  failure: Failure,
  answers: Record<string, unknown> = {},
): { octokit: Octokit; sent: () => number } {
  let sent = 0;
  const fetch = async (input: unknown): Promise<Response> => {
    const asked = new URL(String(input)).pathname;
    const failing = asked === path;
    if (failing) sent += 1;
    if (failing && failure === 'offline') throw new TypeError('fetch failed');
    const response = new Response(
      JSON.stringify(failing ? { message: 'Resource not accessible' } : (answers[asked] ?? {})),
      {
        status: failing ? (failure as number) : 200,
        headers: { 'content-type': 'application/json' },
      },
    );
    /** Pagination reads the URL of an answer, which a built response lacks. */
    return Object.defineProperty(response, 'url', { value: String(input) });
  };
  const octokit = new Octokit({
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    request: { fetch },
  });
  applyResilience(octokit, { sleep: async () => {}, announce: () => {} });
  return { octokit, sent: () => sent };
}

describe('a failed read says why', () => {
  for (const [failure, code, reason, attempts] of EXPECTED) {
    test(`of a repository setting, ${failure}`, async () => {
      const policy: PolicySet = { security: { automated_security_fixes: true } };
      const { octokit, sent } = failingClient(
        '/repos/acme/thing/automated-security-fixes',
        failure,
      );
      const detail = await getRepoDetail(octokit, 'acme', REPOSITORY, policy);
      const [change] = planRepo('acme', detail, policy, OPTIONS);

      assert.equal(sent(), attempts);
      assert.equal(change?.blockedCode, code);
      assert.equal(
        change?.blocked,
        `current value could not be read, so the change was not attempted: ${reason}`,
      );
    });

    test(`of an organization, ${failure}`, async () => {
      const policy: OrganizationPolicy = { profile: { description: 'Tools' } };
      const { octokit } = failingClient('/orgs/acme', failure);
      const observed = await observeResources(RESOURCES, 'organization', policy, {
        octokit,
        owner: 'acme',
      });
      const [change] = organizationPlan(policy, observed);

      assert.equal(change?.blockedCode, code);
      assert.equal(change?.blocked, `could not read the current organization settings: ${reason}`);
    });

    test(`of a listing, ${failure}`, async () => {
      const policy: PolicySet = { labels: [{ name: 'bug', color: 'ff0000' }] };
      const { octokit } = failingClient('/repos/acme/thing/labels', failure);
      const structure = await observeResources(RESOURCES, 'repository', policy, {
        octokit,
        owner: 'acme',
        repo: REPOSITORY,
      });
      const [change] = repositoryPlan(policy, { structure });

      assert.equal(change?.blockedCode, code);
      assert.equal(change?.blocked, `could not read the existing labels: ${reason}`);
    });
  }

  test('of the collection it belongs to, not of its neighbour', () => {
    const changes = repositoryPlan(
      { environments: [{ name: 'production', variables: { REGION: 'eu' } }] },
      {
        structure: {
          environments: [{ name: 'production', reviewers: [], variables: UNREADABLE }],
          readFailures: {
            'labels.': { code: 'read.forbidden', reason: 'another read' },
            'environments.production.variables.': { code: 'read.failed', reason: 'this read' },
          },
        },
      },
    );

    assert.equal(changes[0]?.blocked, 'could not read the existing variables: this read');
    assert.equal(changes[0]?.blockedCode, 'read.failed');
  });

  test('without the query of a URL, on one line', async () => {
    const { readFailure } = await import('../src/resources/diagnostics.js');
    const error = Object.assign(new Error('x'), {
      status: 422,
      response: { data: { message: 'see\nhttps://api.github.com/a?token=abc now' } },
    });

    assert.equal(
      readFailure(error).reason,
      'GitHub answered 422 (see https://api.github.com/a now)',
    );
  });
});

describe('organization Actions say why', () => {
  const forbidden = 'GitHub answered 403 (Resource not accessible)';

  async function refused(
    policy: OrganizationPolicy,
    path: string,
    answers?: Record<string, unknown>,
  ): Promise<Change[]> {
    const { octokit } = failingClient(path, 403, answers);
    const observed = await observeResources(RESOURCES, 'organization', policy, {
      octokit,
      owner: 'acme',
    });
    return organizationPlan(policy, observed);
  }

  test('an endpoint could not be read', async () => {
    const [change] = await refused(
      { actions: { retention_days: 5 } },
      '/orgs/acme/actions/permissions/artifact-and-log-retention',
    );

    assert.equal(change?.blockedCode, 'read.forbidden');
    assert.equal(change?.blocked, `could not read the current value: ${forbidden}`);
  });

  test('the runner groups could not be read', async () => {
    const [change] = await refused(
      { actions: { runner_groups: { build: { visibility: 'all' } } } },
      '/orgs/acme/actions/runner-groups',
    );

    assert.equal(change?.blockedCode, 'read.forbidden');
    assert.equal(change?.blocked, `could not read the runner groups: ${forbidden}`);
  });

  test('a repository could not be looked up', async () => {
    const changes = await refused(
      {
        actions: {
          variables: { REGION: { value: 'eu', visibility: 'selected', repositories: ['api'] } },
        },
      },
      '/repos/acme/api',
      { '/orgs/acme/actions/variables': { total_count: 0, variables: [] } },
    );
    const change = changes.find(({ key }) => key === 'organization.actions.variables.REGION');

    assert.equal(change?.blockedCode, 'read.forbidden');
    assert.equal(change?.blocked, `could not read repository "api": ${forbidden}`);
  });

  for (const [message, code] of [
    ['Upgrade your plan to use runner groups', 'unsupported.plan'],
    ['An enterprise policy sets this', 'unsupported.enforced'],
  ] as const) {
    test(`a write was refused with "${message}"`, async () => {
      const changes = organizationPlan(
        { actions: { runner_groups: { build: { visibility: 'all' } } } },
        { actionsRunnerGroups: [] },
      );
      const client = stubClient();
      client.octokit.request = (async () => {
        throw Object.assign(new Error(message), { status: 403 });
      }) as unknown as typeof client.octokit.request;

      const [result] = await applyResources(
        RESOURCES,
        'organization',
        { write: () => ({ octokit: client.octokit, owner: 'acme' }) },
        changes,
      );

      assert.equal(result?.outcome, 'blocked');
      assert.equal(result?.blockedCode, code);
    });
  }
});

test('a plan is not stale because a check failed differently the second time', async () => {
  const config =
    'owner: acme\ndefaults: { default_branch: { name: trunk, rename_from: [main] } }\n';
  const workflows = 'GET /repos/acme/alpha/contents/.github/workflows';
  const target = fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { alpha: { settings: {}, properties: {}, rulesets: [] } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
  target.edit((state) => {
    state.failures[workflows] = 403;
  });
  const planned = await target.run(['plan', '--out', 'plan.json']);
  assert.equal(planned.status, 1, planned.stderr);
  assert.match(planned.stdout, /GitHub answered 403/u);

  target.edit((state) => {
    state.failures[workflows] = 422;
  });
  const applied = await target.run(['apply', '--plan', 'plan.json', '--yes']);

  assert.doesNotMatch(applied.stdout + applied.stderr, /plan\.stale|no longer|is now/u);
  assert.ok(applied.writes.length > 0, applied.stdout + applied.stderr);
});
