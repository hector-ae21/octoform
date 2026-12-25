/**
 * What every registered family has to hold to, whatever it manages. A family
 * added to the registry without an entry here fails the suite.
 */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { UNREADABLE } from '../src/config/sentinels.js';
import { toPlainChange } from '../src/config/plan-artifact.js';
import { observeResources, planResources } from '../src/resources/engine.js';
import { RESOURCES } from '../src/resources/index.js';
import { claims, createRegistry } from '../src/resources/registry.js';
import type {
  Change,
  OrganizationPolicy,
  PolicySet,
  RegisteredAdapter,
  RepoDetail,
} from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';
import { OPTIONS, REPOSITORY, frozen, stubClient } from './support/resource-stubs.js';
import { KEY_ID, PUBLIC_KEY } from './support/secret-public-key.js';
import { publicKeyLine } from './support/public-keys.js';
import { fingerprint } from '../src/core/fingerprint.js';

process.env.OCTOFORM_SECRET_CONFORMANCE = 'conformance-secret-value';

const GONE_KEY = publicKeyLine('ssh-ed25519', 4);
const SECRET_KEY = { key_id: KEY_ID, key: PUBLIC_KEY };
const STORED_SECRETS = ['STALE', 'GONE'].map((name) => ({
  name,
  updated_at: '2019-01-01T00:00:00Z',
  encrypted_value: '',
  key_id: KEY_ID,
}));

/** A policy under which a family deletes or detaches something. */
interface Deletion<Policy> {
  /** Planned instead of the policy of the case, when that one removes too little. */
  policy?: Policy;
  /** Added to the listings of the case, or replacing them. */
  listings?: Record<string, unknown>;
  /**
   * The risk of every deletion and detachment planned, by key. A removal is
   * never `normal`, and is `sensitive` only where the planner decides that what
   * goes is a grant or a restriction that declaring it again brings back.
   */
  risks: Readonly<Record<string, 'destructive' | 'sensitive'>>;
}

interface Case {
  /** How the family removes, or `false` for one that never deletes or detaches. */
  deletes: Deletion<PolicySet> | false;
  /** A policy that creates, changes and removes something of this family. */
  policy: PolicySet;
  /** What the repository holds before the policy is applied. */
  repository: Partial<FakeRepository>;
  /** The same, as the reads the family makes answer it. */
  listings: Record<string, unknown>;
  /** What the repository is observed to be, where the family plans from that. */
  target?: Partial<RepoDetail>;
  /** How many requests the writes take, when it is not one for each change. */
  requests?: number;
  /** How many public keys successful writes ask for. */
  publicKeys?: number;
  /**
   * What an unreadable state looks like, for a family that plans from the
   * observed repository instead of from parts of its own.
   */
  unreadableTarget?: Partial<RepoDetail>;
  /** Local files the configuration copies from, by name. */
  localFiles?: string[];
  /** The accounts and Apps the fake GitHub knows, by id. */
  accounts?: { users: Record<string, number>; apps: Record<string, number> };
  /** The family warns about what it could not read instead of blocking. */
  warnsWhenUnreadable?: boolean;
}

const SETTINGS = {
  'features.issues': false,
  'features.wiki': true,
  'repo.description': null,
  'repo.topics': [],
  'security.vulnerability_alerts': false,
  'security.code_security': false,
  'security.code_scanning_default_setup': false,
};

const collaborators = [{ login: 'eli', role_name: 'write' }];
const teams = [{ slug: 'core', permission: 'pull' }];

const labels = [
  { name: 'bug', color: '000000', description: null },
  { name: 'maintenance', color: 'cccccc', description: null },
  { name: 'obsolete', color: 'cccccc', description: null },
];

const milestones = [
  { number: 1, title: 'Second', state: 'open', description: null },
  { number: 2, title: 'Before', state: 'open', description: null },
  { number: 3, title: 'Dropped', state: 'closed', description: null },
];

const CASES: Record<string, Case> = {
  settings: {
    deletes: false,
    policy: {
      features: { issues: true, wiki: false },
      repo: { description: 'Tool', topics: ['cli'] },
      security: {
        vulnerability_alerts: true,
        code_security: true,
        code_scanning_default_setup: true,
        code_scanning: { query_suite: 'extended' },
      },
    },
    repository: {
      settings: {
        has_issues: false,
        has_wiki: true,
        security_and_analysis: { code_security: { status: 'disabled' } },
      },
    },
    listings: {},
    target: { settings: SETTINGS },
    requests: 4,
    unreadableTarget: {
      settings: Object.fromEntries(Object.keys(SETTINGS).map((key) => [key, UNREADABLE])),
    },
  },
  default_branch: {
    deletes: false,
    policy: { default_branch: { name: 'main', rename_from: ['master'] } },
    repository: { settings: { default_branch: 'master' } },
    listings: { 'GET /repos/{owner}/{repo}/contents/{path}': null },
    target: { default_branch: 'master' },
    warnsWhenUnreadable: true,
  },
  ensure_branches: {
    deletes: false,
    policy: { ensure_branches: ['develop'] },
    repository: {},
    listings: {
      'GET /repos/{owner}/{repo}/branches/{branch}': null,
      'GET /repos/{owner}/{repo}/git/ref/{ref}': { object: { sha: 'abc' } },
    },
    requests: 2,
  },
  access: {
    deletes: { risks: { 'access.users.eli': 'destructive' } },
    policy: { access: { users: { dana: 'write', eli: 'none' }, teams: { core: 'write' } } },
    repository: { collaborators: { eli: 'write' }, teams: { core: 'read' } },
    listings: {
      'GET /repos/{owner}/{repo}/collaborators': collaborators,
      'GET /repos/{owner}/{repo}/invitations': [],
      'GET /repos/{owner}/{repo}/teams': teams,
    },
  },
  labels: {
    deletes: { risks: { 'labels.obsolete': 'destructive' } },
    policy: {
      labels: [
        { name: 'bug', color: '#FF0000', description: 'Broken' },
        { name: 'feature', color: '00ff00' },
        { name: 'chore', rename_from: ['maintenance'] },
        { name: 'obsolete', mode: 'absent' },
      ],
    },
    repository: { labels },
    listings: { 'GET /repos/{owner}/{repo}/labels': labels },
  },
  milestones: {
    deletes: { risks: { 'milestones.Dropped': 'destructive' } },
    policy: {
      milestones: [
        { title: 'First', description: 'The first one', due: '2030-01-31', state: 'open' },
        { title: 'Second', state: 'closed' },
        { title: 'Renamed', rename_from: ['Before'] },
        { title: 'Dropped', mode: 'absent' },
      ],
    },
    repository: { milestones },
    listings: { 'GET /repos/{owner}/{repo}/milestones': milestones },
  },
  dependabot: {
    deletes: { risks: { 'dependabot.secrets.GONE': 'destructive' } },
    policy: {
      dependabot: {
        secrets: {
          FRESH: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' },
          GONE: { mode: 'absent' },
        },
      },
    },
    repository: { dependabotSecrets: STORED_SECRETS },
    listings: {
      'GET /repos/{owner}/{repo}/dependabot/secrets': STORED_SECRETS,
      'GET /repos/{owner}/{repo}/dependabot/secrets/public-key': SECRET_KEY,
    },
    publicKeys: 1,
  },
  codespaces: {
    deletes: { risks: { 'codespaces.secrets.GONE': 'destructive' } },
    policy: {
      codespaces: {
        secrets: {
          FRESH: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' },
          GONE: { mode: 'absent' },
        },
      },
    },
    repository: { codespacesSecrets: STORED_SECRETS },
    listings: {
      'GET /repos/{owner}/{repo}/codespaces/secrets': STORED_SECRETS,
      'GET /repos/{owner}/{repo}/codespaces/secrets/public-key': SECRET_KEY,
    },
    publicKeys: 1,
  },
  copilot: {
    deletes: false,
    requests: 1,
    policy: { copilot: { code_review: { effort: 'high', mcp: true } } },
    repository: {
      copilotCodeReview: {
        review_effort: { configured: null, effective: 'low' },
        available_review_efforts: ['low', 'high'],
        severity_filter: 'no_filter',
        custom_instructions_enabled: true,
        cross_repo_context_enabled: false,
        mcp_enabled: false,
      },
    },
    listings: {
      'GET /repos/{owner}/{repo}/copilot/code-review/settings': {
        review_effort: { configured: null, effective: 'low' },
        available_review_efforts: ['low', 'high'],
        severity_filter: 'no_filter',
        custom_instructions_enabled: true,
        mcp_enabled: false,
        cross_repo_context_enabled: false,
      },
    },
  },
  interactions: {
    deletes: false,
    requests: 3,
    policy: {
      interactions: { pull_request_cap: { enabled: true, max_open: 5, bypass: ['eli'] } },
    },
    repository: {
      pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: false },
      pullRequestCapBypass: ['old'],
    },
    listings: {
      'GET /repos/{owner}/{repo}/interaction-limits/pulls/creation-cap': {
        enabled: false,
        max_open_pull_requests: 10,
        include_drafts: false,
      },
      'GET /repos/{owner}/{repo}/interaction-limits/pulls/bypass-list': [{ login: 'old' }],
    },
  },
  webhooks: {
    deletes: {
      policy: { webhooks: [{ url: 'https://gone.example.com/', mode: 'absent' }] },
      listings: {
        'GET /repos/{owner}/{repo}/hooks': [
          {
            id: 2,
            updated_at: '2019-01-01T00:00:00Z',
            config: { url: 'https://gone.example.com/' },
          },
        ],
      },
      risks: { 'webhooks.https://gone.example.com/': 'destructive' },
    },
    policy: {
      webhooks: [
        {
          url: 'https://new.example.com/',
          events: ['push'],
          secret: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' },
        },
      ],
    },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/hooks': [] },
  },
  autolinks: {
    deletes: {
      policy: { autolinks: [{ prefix: 'GONE-', mode: 'absent' }] },
      listings: {
        'GET /repos/{owner}/{repo}/autolinks': [
          { id: 2, key_prefix: 'GONE-', url_template: 'https://gone.example.com/<num>' },
        ],
      },
      risks: { 'autolinks.GONE-': 'destructive' },
    },
    policy: { autolinks: [{ prefix: 'NEW-', url: 'https://new.example.com/<num>' }] },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/autolinks': [] },
  },
  deploy_keys: {
    deletes: {
      policy: { deploy_keys: [{ key: GONE_KEY, mode: 'absent' }] },
      listings: {
        'GET /repos/{owner}/{repo}/keys': [
          { id: 2, title: 'Gone', key: GONE_KEY, read_only: true },
        ],
      },
      risks: { [`deploy_keys.${fingerprint(GONE_KEY)}`]: 'destructive' },
    },
    policy: { deploy_keys: [{ title: 'New', key: publicKeyLine('ssh-ed25519', 5) }] },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/keys': [] },
  },
  pages: {
    deletes: {
      policy: { pages: { mode: 'absent' } },
      risks: { pages: 'destructive' },
    },
    policy: {
      pages: { build: 'branch', source: { branch: 'gh-pages' }, domain: '', https_enforced: true },
    },
    repository: {
      pages: { build_type: 'workflow', cname: 'old.example.com', https_enforced: false },
    },
    listings: {
      'GET /repos/{owner}/{repo}/pages': {
        build_type: 'workflow',
        cname: 'old.example.com',
        https_enforced: false,
      },
    },
    requests: 3,
  },
  properties: {
    deletes: false,
    policy: { properties: { tier: 'gold' } },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/properties/values': [] },
  },
  actions: {
    deletes: {
      risks: { 'actions.variables.OLD': 'destructive', 'actions.secrets.GONE': 'destructive' },
    },
    policy: {
      actions: {
        allowed_actions: 'selected',
        selected_actions: { github_owned: true, patterns: ['acme/*'] },
        workflow_permissions: { default: 'read' },
        variables: { NEW: '1', CHANGED: '2', OLD: { mode: 'absent' } },
        secrets: {
          FRESH: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' },
          STALE: { from_env: 'OCTOFORM_SECRET_CONFORMANCE', updated_since: '2020-06-01' },
          GONE: { mode: 'absent' },
        },
      },
    },
    repository: {
      actions: {
        permissions: { allowed_actions: 'selected' },
        'permissions/workflow': { default_workflow_permissions: 'write' },
      },
      variables: [
        { name: 'CHANGED', value: '1' },
        { name: 'OLD', value: '1' },
      ],
      secrets: STORED_SECRETS,
    },
    listings: {
      'GET /repos/{owner}/{repo}/actions/secrets': STORED_SECRETS,
      'GET /repos/{owner}/{repo}/actions/secrets/public-key': SECRET_KEY,
      'GET /repos/{owner}/{repo}/actions/permissions': {
        enabled: true,
        allowed_actions: 'selected',
      },
      'GET /repos/{owner}/{repo}/actions/permissions/selected-actions': { patterns_allowed: [] },
      'GET /repos/{owner}/{repo}/actions/permissions/workflow': {
        default_workflow_permissions: 'write',
        can_approve_pull_request_reviews: false,
      },
      'GET /repos/{owner}/{repo}/actions/variables': [
        { name: 'CHANGED', value: '1' },
        { name: 'OLD', value: '1' },
      ],
    },
    requests: 9,
  },
  environments: {
    deletes: {
      policy: {
        environments: [
          {
            name: 'production',
            deploy_from: { branches: ['main'] },
            protection_apps: ['gate'],
            variables: { OLD: { mode: 'absent' } },
            secrets: { GONE: { mode: 'absent' } },
          },
          { name: 'staging', mode: 'absent' },
        ],
      },
      listings: {
        'GET /repos/{owner}/{repo}/environments': [
          {
            name: 'production',
            protection_rules: [],
            deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
          },
          { name: 'staging', protection_rules: [], deployment_branch_policy: null },
        ],
        'GET /repos/{owner}/{repo}/environments/{environment_name}/variables': [
          { name: 'OLD', value: '1' },
        ],
        'GET /repos/{owner}/{repo}/environments/{environment_name}/secrets': STORED_SECRETS,
      },
      risks: {
        'environments.production.branches.old': 'sensitive',
        'environments.production.protection_apps.other': 'sensitive',
        'environments.production.variables.OLD': 'destructive',
        'environments.production.secrets.GONE': 'destructive',
        'environments.staging': 'destructive',
      },
    },
    accounts: { users: { dana: 600 }, apps: { gate: 3 } },
    policy: {
      environments: [
        {
          name: 'production',
          reviewers: ['dana'],
          deploy_from: { branches: ['main'] },
          protection_apps: ['gate'],
          variables: { REGION: 'eu' },
          secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' } },
        },
      ],
    },
    publicKeys: 1,
    repository: {},
    listings: {
      'GET /repos/{owner}/{repo}/environments': [
        {
          name: 'production',
          protection_rules: [],
          deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
        },
      ],
      'GET /users/{username}': { id: 5 },
      'GET /repos/{owner}/{repo}/environments/{environment_name}/deployment-branch-policies': [
        { id: 1, name: 'old', type: 'branch' },
      ],
      'GET /repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules': {
        custom_deployment_protection_rules: [{ id: 2, app: { slug: 'other' } }],
      },
      'GET /repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules/apps':
        [{ id: 3, slug: 'gate' }],
      'GET /repos/{owner}/{repo}/environments/{environment_name}/variables': [],
      'GET /repos/{owner}/{repo}/environments/{environment_name}/secrets': [],
      'GET /repos/{owner}/{repo}/environments/{environment_name}/secrets/public-key': SECRET_KEY,
    },
  },
  actions_policies: {
    deletes: false,
    policy: { actions_policies: [{ name: 'trusted', allowed_events: ['push'] }] },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/actions/policies': [] },
  },
  protection: {
    deletes: false,
    policy: {
      branch_protection: [{ branch: 'release', enforce_admins: true }],
      rulesets: [{ name: 'main', target_branches: ['main'], block_deletion: true }],
    },
    repository: { branches: ['release'] },
    listings: {
      'GET /repos/{owner}/{repo}/branches/{branch}/protection': Object.assign(
        new Error('Branch not protected'),
        { status: 404 },
      ),
      'GET /repos/{owner}/{repo}/branches/{branch}': { name: 'release' },
      'GET /repos/{owner}/{repo}/rulesets': [],
    },
  },
  files: {
    deletes: false,
    policy: {
      files: [{ path: 'LICENSE', from: 'package.json', mode: 'create-if-missing' }],
    },
    repository: {},
    listings: { 'GET /repos/{owner}/{repo}/contents/{path}': null },
    localFiles: ['package.json'],
  },
};

const adapters = RESOURCES.scopes.repository;

/** The risk of each change that deletes or detaches, by key. */
const removals = (changes: readonly Change[]): Record<string, string> =>
  Object.fromEntries(
    changes
      .filter((change) => change.operation === 'delete' || change.operation === 'detach')
      .map((change) => [change.key, change.risk]),
  );

test('every registered family is covered', () => {
  assert.deepEqual(
    [...adapters, ...RESOURCES.scopes.organization].map((adapter) => adapter.id).sort(),
    [...Object.keys(CASES), ...Object.keys(ORGANIZATION_CASES)].sort(),
  );
});

const alone = (adapter: RegisteredAdapter<'repository'>) =>
  createRegistry({ repository: [{ ...adapter, after: [] }], organization: [] });

async function observed(
  adapter: RegisteredAdapter<'repository'>,
  policy: PolicySet,
  listings: Record<string, unknown>,
  target: Partial<RepoDetail> = {},
): Promise<{ held: object; calls: number }> {
  const client = stubClient(listings);
  const parts = await observeResources(alone(adapter), 'repository', policy, {
    octokit: client.octokit,
    owner: 'acme',
    repo: { ...REPOSITORY, ...target },
  });
  return { held: parts ?? {}, calls: client.calls.length };
}

const planned = (
  adapter: RegisteredAdapter<'repository'>,
  policy: PolicySet,
  held: object,
  target: Partial<RepoDetail> = {},
): Change[] =>
  planResources(alone(adapter), 'repository', {
    owner: 'acme',
    repo: REPOSITORY.name,
    policy,
    target: { ...REPOSITORY, ...target },
    held,
    options: OPTIONS,
  });

for (const adapter of adapters) {
  const example = CASES[adapter.id];
  if (example === undefined) continue;

  describe(`the family ${adapter.id}`, () => {
    test('asks for nothing when the policy is silent', async () => {
      const client = stubClient();
      assert.equal(adapter.prepare({}), undefined);
      const parts = await observeResources(
        alone(adapter),
        'repository',
        {},
        { octokit: client.octokit, owner: 'acme', repo: REPOSITORY },
      );
      assert.equal(parts, undefined);
      assert.deepEqual(client.calls, []);
    });

    test('plans from its input alone, without changing it', async () => {
      const { held } = await observed(adapter, example.policy, example.listings, example.target);
      const policy = frozen(structuredClone(example.policy));
      const state = frozen(structuredClone(held));

      const first = planned(adapter, policy, state, example.target);

      assert.ok(first.length > 0, 'the example has to differ from what is there');
      assert.deepEqual(planned(adapter, policy, state, example.target), first);
    });

    test('plans only its own keys, with payloads a saved plan can carry', async () => {
      const { held } = await observed(adapter, example.policy, example.listings, example.target);

      for (const change of planned(adapter, example.policy, held, example.target)) {
        assert.ok(claims(adapter.keys, change.key), change.key);
        assert.deepEqual(
          JSON.parse(JSON.stringify(toPlainChange(change))).payload,
          change.payload,
          change.key,
        );
      }
    });

    for (const failing of [false, true]) {
      test(`answers once for each change when writes ${failing ? 'fail' : 'succeed'}`, async () => {
        const { held } = await observed(adapter, example.policy, example.listings, example.target);
        const changes = planned(adapter, example.policy, held, example.target).map(
          (change) => JSON.parse(JSON.stringify(toPlainChange(change))) as Change,
        );
        const client = stubClient(example.listings, failing);

        const outcomes = await adapter.apply(
          { octokit: client.octokit, owner: 'acme', repo: 'thing', renamed: () => {} },
          changes,
        );

        assert.deepEqual(
          outcomes.map((outcome) => outcome.id).sort(),
          changes.map((change) => change.id).sort(),
        );
        for (const outcome of outcomes) {
          assert.equal(outcome.outcome, failing ? 'failed' : 'applied', outcome.error);
        }
        const expected = failing ? undefined : example.requests;
        if (expected !== undefined) assert.equal(client.calls.length, expected);
        else if (example.requests === undefined) {
          assert.equal(
            client.calls.length,
            changes.length + (failing ? 0 : (example.publicKeys ?? 0)),
          );
        }
      });
    }

    test('blocks, and removes nothing, when the state cannot be read', async () => {
      const { held, calls } = await observed(adapter, example.policy, {}, example.target);
      assert.ok(example.unreadableTarget !== undefined || calls > 0);
      const { readFailures: _, ...parts } = held as { readFailures?: unknown };
      assert.deepEqual(parts, {});

      const changes = planned(adapter, example.policy, held, {
        ...example.target,
        ...example.unreadableTarget,
      });

      assert.ok(changes.length > 0);
      for (const change of changes) {
        assert.notEqual(change.operation, 'delete', change.key);
        if (example.warnsWhenUnreadable) {
          assert.ok(change.warning, change.key);
          continue;
        }
        assert.ok(change.blocked, change.key);
        assert.equal(change.payload, undefined, change.key);
      }
    });

    test('rates every deletion and detachment it plans', async () => {
      const deletion = example.deletes || undefined;
      const policy = deletion?.policy ?? example.policy;
      const listings = { ...example.listings, ...deletion?.listings };
      const { held } = await observed(adapter, policy, listings, example.target);

      assert.deepEqual(
        removals(planned(adapter, policy, held, example.target)),
        deletion?.risks ?? {},
      );
    });

    test('plans nothing a second time', async () => {
      const github = fixture(
        JSON.stringify({ version: 1, owners: { acme: { defaults: example.policy } } }),
        {
          acme: {
            id: 11,
            kind: 'org',
            settings: {},
            repos: {
              thing: {
                settings: {},
                properties: {},
                rulesets: [],
                ...structuredClone(example.repository),
              },
            },
            properties: {},
            rulesets: [],
            teams: {},
            roles: [],
          },
        },
      );
      github.edit((state) => Object.assign(state, example.accounts));

      for (const name of example.localFiles ?? []) {
        writeFileSync(join(github.dir, name), '{}\n', 'utf8');
      }
      const applied = await github.run(['apply', '--yes', '--allow-destructive']);
      assert.equal(applied.status, 0, applied.stdout + applied.stderr);
      assert.ok(applied.writes.length > 0);

      const again = await github.run(['plan', '--format', 'json']);
      const { owners } = JSON.parse(again.stdout) as {
        owners: Array<{ result: { changes: unknown[] } }>;
      };
      assert.deepEqual(owners[0]?.result.changes, []);
      assert.equal(again.status, 0, again.stderr);
    });
  });
}

interface OrganizationCase {
  /** How the family removes, or `false` for one that never deletes or detaches. */
  deletes: Deletion<OrganizationPolicy> | false;
  policy: OrganizationPolicy;
  owner: Partial<FakeOwner>;
  listings: Record<string, unknown>;
  /** How many requests the writes take, when it is not one for each change. */
  requests?: number;
  /** Public keys the writes ask for, each with a request of its own. */
  publicKeys?: number;
  /** The family reads for any organization policy, whatever it is about. */
  readsWhenSilent?: boolean;
}

const ORGANIZATION_CASES: Record<string, OrganizationCase> = {
  organization_actions: {
    deletes: {
      policy: {
        actions: {
          oidc_subject: { properties: [] },
          runner_groups: { build: { mode: 'absent' } },
          variables: { OLD: { mode: 'absent' } },
          secrets: { GONE: { mode: 'absent' } },
        },
      },
      listings: {
        'GET /orgs/{org}/actions/secrets': STORED_SECRETS,
        'GET /orgs/{org}/actions/oidc/customization/properties/repo': [
          { custom_property_name: 'tier' },
        ],
        'GET /orgs/{org}/actions/runner-groups': [{ id: 2, name: 'build', visibility: 'all' }],
        'GET /orgs/{org}/actions/variables': [{ name: 'OLD', value: '1', visibility: 'all' }],
      },
      risks: {
        'organization.actions.oidc_subject.properties.tier': 'sensitive',
        'organization.actions.runner_groups.build': 'destructive',
        'organization.actions.variables.OLD': 'destructive',
        'organization.actions.secrets.GONE': 'destructive',
      },
    },
    policy: {
      actions: {
        enabled_repositories: 'selected',
        repositories: ['api'],
        workflow_permissions: { default: 'write' },
        runner_groups: { build: { visibility: 'selected', repositories: ['api'] } },
        variables: { REGION: { value: 'eu', visibility: 'all' } },
        secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_CONFORMANCE', visibility: 'all' } },
      },
    },
    publicKeys: 1,
    owner: { repos: { api: { settings: {}, properties: {}, rulesets: [] } } },
    listings: {
      'GET /orgs/{org}/actions/permissions': { enabled_repositories: 'all' },
      'GET /orgs/{org}/actions/permissions/workflow': {
        default_workflow_permissions: 'read',
        can_approve_pull_request_reviews: false,
      },
      'GET /orgs/{org}/actions/runner-groups': [],
      'GET /orgs/{org}/actions/variables': [],
      'GET /orgs/{org}/actions/secrets': [],
      'GET /orgs/{org}/actions/secrets/public-key': SECRET_KEY,
      'GET /repos/{owner}/{repo}': { id: 1 },
    },
  },
  organization_dependabot: {
    deletes: {
      policy: { dependabot: { secrets: { GONE: { mode: 'absent' } } } },
      listings: { 'GET /orgs/{org}/dependabot/secrets': STORED_SECRETS },
      risks: { 'organization.dependabot.secrets.GONE': 'destructive' },
    },
    policy: {
      dependabot: {
        default_level: 'internal',
        repositories: ['api'],
        secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_CONFORMANCE', visibility: 'all' } },
      },
    },
    publicKeys: 1,
    owner: {
      repos: { api: { settings: { visibility: 'private' }, properties: {}, rulesets: [] } },
    },
    listings: {
      'GET /orgs/{org}/dependabot/repository-access': {
        default_level: null,
        accessible_repositories: [],
      },
      'GET /orgs/{org}/dependabot/secrets': [],
      'GET /orgs/{org}/dependabot/secrets/public-key': SECRET_KEY,
      'GET /repos/{owner}/{repo}': { id: 1 },
    },
  },
  organization_codespaces: {
    deletes: {
      policy: { codespaces: { secrets: { GONE: { mode: 'absent' } } } },
      listings: { 'GET /orgs/{org}/codespaces/secrets': STORED_SECRETS },
      risks: { 'organization.codespaces.secrets.GONE': 'destructive' },
    },
    policy: {
      codespaces: {
        secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_CONFORMANCE', visibility: 'all' } },
      },
    },
    publicKeys: 1,
    owner: {},
    listings: {
      'GET /orgs/{org}/codespaces/secrets': [],
      'GET /orgs/{org}/codespaces/secrets/public-key': SECRET_KEY,
    },
  },
  organization_copilot: {
    deletes: false,
    policy: {
      copilot: {
        code_review: { default_effort: 'high', runner: { type: 'labeled', labels: ['gpu'] } },
      },
    },
    requests: 2,
    owner: {
      copilotEffort: {
        default_review_effort: {
          configured: null,
          effective: 'low',
          editable: true,
          managed_by: 'organization',
        },
        available_review_efforts: ['low', 'high'],
      },
      copilotRunner: {
        runner_type: 'standard',
        runner_labels: [],
        runner_group_name: null,
        allow_repository_customization: true,
        configured_by: 'code_review',
      },
    },
    listings: {
      'GET /orgs/{org}/copilot/code-review/settings': {
        default_review_effort: {
          configured: null,
          effective: 'low',
          editable: true,
          managed_by: 'organization',
        },
        available_review_efforts: ['low', 'high'],
      },
      'GET /orgs/{org}/copilot/code-review/runner': {
        runner_type: 'standard',
        runner_labels: [],
        runner_group_name: null,
        allow_repository_customization: true,
        configured_by: 'code_review',
      },
    },
  },
  organization_interactions: {
    deletes: false,
    requests: 1,
    policy: { interactions: { pull_request_cap: { enabled: true, max_open: 5 } } },
    owner: {
      pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: false },
    },
    listings: {
      'GET /orgs/{org}/interaction-limits/pulls/creation-cap': {
        enabled: false,
        max_open_pull_requests: 10,
        include_drafts: false,
      },
    },
  },
  organization_webhooks: {
    deletes: {
      policy: { webhooks: [{ url: 'https://gone.example.com/', mode: 'absent' }] },
      listings: {
        'GET /orgs/{org}/hooks': [
          {
            id: 2,
            updated_at: '2019-01-01T00:00:00Z',
            config: { url: 'https://gone.example.com/' },
          },
        ],
      },
      risks: { 'organization.webhooks.https://gone.example.com/': 'destructive' },
    },
    policy: {
      webhooks: [
        {
          url: 'https://new.example.com/',
          events: ['push'],
          secret: { from_env: 'OCTOFORM_SECRET_CONFORMANCE' },
        },
      ],
    },
    owner: {},
    listings: { 'GET /orgs/{org}/hooks': [] },
  },
  organization_security: {
    deletes: {
      policy: { security: { configurations: [{ name: 'gone', mode: 'absent' }] } },
      listings: {
        'GET /orgs/{org}/code-security/configurations': [{ id: 2, name: 'gone' }],
      },
      risks: { 'organization.security.configurations.gone': 'destructive' },
    },
    policy: {
      security: {
        configurations: [
          {
            name: 'base',
            settings: { dependency_graph: 'enabled' },
            default_for: 'all',
            repositories: ['api'],
          },
        ],
        immutable_releases: { enforced_repositories: 'selected', repositories: ['api'] },
        push_protection_patterns: { github_token: 'enabled' },
      },
    },
    owner: {
      repos: { api: { settings: {}, properties: {}, rulesets: [] } },
      immutableReleases: { enforced_repositories: 'selected' },
      securityConfigurations: [
        {
          id: 2,
          name: 'base',
          target_type: 'organization',
          held: { dependency_graph: 'disabled' },
        },
      ],
      patterns: {
        pattern_config_version: 'v1',
        provider_pattern_overrides: [{ token_type: 'github_token', setting: 'not-set' }],
        custom_pattern_overrides: [],
      },
    },
    listings: {
      'GET /orgs/{org}/code-security/configurations': [
        { id: 2, name: 'base', dependency_graph: 'disabled' },
      ],
      'GET /orgs/{org}/code-security/configurations/defaults': [],
      'GET /orgs/{org}/code-security/configurations/{configuration_id}/repositories': [],
      'GET /orgs/{org}/settings/immutable-releases': { enforced_repositories: 'selected' },
      'GET /orgs/{org}/settings/immutable-releases/repositories': [],
      'GET /orgs/{org}/secret-scanning/pattern-configurations': {
        pattern_config_version: 'v1',
        provider_pattern_overrides: [{ token_type: 'github_token', setting: 'not-set' }],
      },
      'GET /repos/{owner}/{repo}': { id: 1 },
    },
    /** The pattern settings are read again for their version. */
    publicKeys: 1,
  },
  organization_settings: {
    deletes: false,
    policy: { profile: { name: 'Acme' }, members: { base_permission: 'read' } },
    owner: { settings: { name: 'Old', default_repository_permission: 'write' } },
    listings: {
      'GET /orgs/{org}': { name: 'Old', default_repository_permission: 'write' },
    },
    requests: 1,
    readsWhenSilent: true,
  },
  property_definitions: {
    deletes: {
      policy: { properties: { tier: { value_type: 'string', mode: 'absent' } } },
      listings: {
        'GET /orgs/{org}/properties/schema': [{ property_name: 'tier', value_type: 'string' }],
      },
      risks: { 'organization.properties.tier': 'destructive' },
    },
    policy: { properties: { tier: { value_type: 'string' } } },
    owner: {},
    listings: { 'GET /orgs/{org}/properties/schema': [] },
  },
  teams: {
    deletes: {
      policy: {
        teams: {
          core: { membership: { maintainers: ['admin'], authoritative: true } },
          old: { mode: 'absent' },
        },
      },
      listings: {
        'GET /orgs/{org}/teams': [
          { id: 1, slug: 'core', name: 'core', privacy: 'closed' },
          { id: 2, slug: 'old', name: 'old', privacy: 'closed' },
        ],
        'GET /orgs/{org}/members': [],
        'GET /orgs/{org}/teams/{team_slug}/members': [{ login: 'eli' }],
        'GET /orgs/{org}/teams/{team_slug}/invitations': [],
      },
      risks: {
        'organization.membership.core.eli': 'destructive',
        'organization.teams.old': 'destructive',
      },
    },
    policy: { teams: { core: { privacy: 'closed', membership: { members: ['dana'] } } } },
    owner: {},
    listings: { 'GET /orgs/{org}/teams': [] },
  },
  roles: {
    deletes: {
      policy: { roles: { auditor: { users: ['admin'], authoritative: true } } },
      listings: {
        'GET /orgs/{org}/organization-roles/{role_id}/users': [
          { login: 'admin' },
          { login: 'eli' },
        ],
      },
      risks: { 'organization.roles.auditor.users.eli': 'sensitive' },
    },
    policy: { roles: { auditor: { users: ['dana'] } } },
    owner: { roles: [{ id: 4, name: 'auditor', users: [], teams: [] }] },
    listings: {
      'GET /orgs/{org}/organization-roles': { roles: [{ id: 4, name: 'auditor' }] },
      'GET /orgs/{org}/organization-roles/{role_id}/users': [],
      'GET /orgs/{org}/organization-roles/{role_id}/teams': [],
    },
  },
  organization_actions_policies: {
    deletes: false,
    policy: {
      actions_policies: [
        { name: 'everywhere', repositories: { include: ['~ALL'] }, require_lockfile: true },
      ],
    },
    owner: {},
    listings: { 'GET /orgs/{org}/actions/policies': [] },
  },
  organization_rulesets: {
    deletes: false,
    policy: {
      rulesets: [
        {
          name: 'everywhere',
          target_branches: ['main'],
          repositories: { include: ['~ALL'] },
          block_deletion: true,
        },
      ],
    },
    owner: {},
    listings: { 'GET /orgs/{org}/rulesets': [] },
  },
};

const aloneInOrganization = (adapter: RegisteredAdapter<'organization'>) =>
  createRegistry({ repository: [], organization: [{ ...adapter, after: [] }] });

async function observedOrganization(
  adapter: RegisteredAdapter<'organization'>,
  policy: OrganizationPolicy,
  listings: Record<string, unknown>,
): Promise<{ held: object; calls: number }> {
  const client = stubClient(listings);
  const parts = await observeResources(aloneInOrganization(adapter), 'organization', policy, {
    octokit: client.octokit,
    owner: 'acme',
  });
  return { held: parts ?? {}, calls: client.calls.length };
}

const plannedForOrganization = (
  adapter: RegisteredAdapter<'organization'>,
  policy: OrganizationPolicy,
  held: object,
): Change[] =>
  planResources(aloneInOrganization(adapter), 'organization', {
    owner: 'acme',
    policy,
    target: { owner: 'acme' },
    held,
    options: { ownerKind: 'org', actor: 'admin' },
  });

for (const adapter of RESOURCES.scopes.organization) {
  const example = ORGANIZATION_CASES[adapter.id];
  if (example === undefined) continue;

  describe(`the family ${adapter.id}`, () => {
    test('asks for nothing when the policy is silent', () => {
      assert.equal(adapter.prepare({}) === undefined, !example.readsWhenSilent);
      assert.deepEqual(plannedForOrganization(adapter, {}, {}), []);
    });

    test('plans from its input alone, without changing it', async () => {
      const { held } = await observedOrganization(adapter, example.policy, example.listings);
      const policy = frozen(structuredClone(example.policy));
      const state = frozen(held);

      const first = plannedForOrganization(adapter, policy, state);

      assert.ok(first.length > 0, 'the example has to differ from what is there');
      assert.deepEqual(plannedForOrganization(adapter, policy, state), first);
    });

    test('plans only its own keys, with payloads a saved plan can carry', async () => {
      const { held } = await observedOrganization(adapter, example.policy, example.listings);

      for (const change of plannedForOrganization(adapter, example.policy, held)) {
        assert.ok(claims(adapter.keys, change.key), change.key);
        assert.deepEqual(
          JSON.parse(JSON.stringify(toPlainChange(change))).payload,
          change.payload,
          change.key,
        );
      }
    });

    for (const failing of [false, true]) {
      test(`answers once for each change when writes ${failing ? 'fail' : 'succeed'}`, async () => {
        const { held } = await observedOrganization(adapter, example.policy, example.listings);
        const changes = plannedForOrganization(adapter, example.policy, held).map(
          (change) => JSON.parse(JSON.stringify(toPlainChange(change))) as Change,
        );
        const client = stubClient(example.listings, failing);

        const outcomes = await adapter.apply({ octokit: client.octokit, owner: 'acme' }, changes);

        assert.deepEqual(
          outcomes.map((outcome) => outcome.id).sort(),
          changes.map((change) => change.id).sort(),
        );
        for (const outcome of outcomes) {
          assert.equal(outcome.outcome, failing ? 'failed' : 'applied', outcome.error);
        }
        assert.equal(
          client.calls.length,
          example.requests ?? changes.length + (failing ? 0 : (example.publicKeys ?? 0)),
        );
      });
    }

    test('blocks, and removes nothing, when the state cannot be read', async () => {
      const { held, calls } = await observedOrganization(adapter, example.policy, {});
      assert.ok(calls > 0);

      const changes = plannedForOrganization(adapter, example.policy, held);

      assert.ok(changes.length > 0);
      for (const change of changes) {
        assert.ok(change.blocked, change.key);
        assert.notEqual(change.operation, 'delete', change.key);
        assert.equal(change.payload, undefined, change.key);
      }
    });

    test('rates every deletion and detachment it plans', async () => {
      const deletion = example.deletes || undefined;
      const policy = deletion?.policy ?? example.policy;
      const listings = { ...example.listings, ...deletion?.listings };
      const { held } = await observedOrganization(adapter, policy, listings);

      assert.deepEqual(
        removals(plannedForOrganization(adapter, policy, held)),
        deletion?.risks ?? {},
      );
    });

    test('plans nothing a second time', async () => {
      const github = fixture(
        JSON.stringify({
          version: 1,
          owners: { acme: { organization: example.policy } },
        }),
        {
          acme: {
            id: 11,
            kind: 'org',
            settings: {},
            repos: {},
            properties: {},
            rulesets: [],
            teams: {},
            roles: [],
            ...structuredClone(example.owner),
          },
        },
      );

      const applied = await github.run(['apply', '--yes']);
      assert.equal(applied.status, 0, applied.stdout + applied.stderr);
      assert.ok(applied.writes.length > 0);

      const again = await github.run(['plan', '--format', 'json']);
      const { owners } = JSON.parse(again.stdout) as {
        owners: Array<{ result: { changes: unknown[] } }>;
      };
      assert.deepEqual(owners[0]?.result.changes, []);
      assert.equal(again.status, 0, again.stderr);
    });
  });
}
