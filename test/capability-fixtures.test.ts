/**
 * The published capability register, held to what the planner actually does.
 *
 * `reference/capabilities.json` ships with every release and states, for each
 * thing octoform manages, which kinds of owner it works on. That is a claim
 * about behaviour, and a claim in a generated artifact is the easiest kind to
 * let go stale — nothing breaks when it stops being true, it just quietly
 * misinforms whoever reads it.
 *
 * So each capability that a repository policy can express is planned here
 * against all four combinations of owner kind and visibility, and the register
 * is required to agree: what it says is organisation-only must block on a
 * personal repository, and what it says works on both must not block for that
 * reason on either.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { planRepo } from '../src/core/plan.js';
import { capability } from '../src/github/capabilities.js';
import type {
  Change,
  OwnerKind,
  PlanOptions,
  PolicySet,
  RepoDetail,
  RepoStructure,
} from '../src/types/index.js';
import { publicKeyLine } from './support/public-keys.js';
import { fingerprint } from '../src/core/fingerprint.js';

const BUILD_KEY = publicKeyLine('ssh-ed25519', 8);
interface RegisterCapability {
  id: string;
  support: string;
  ownerKinds: string[];
  configPaths: string[];
  readRoutes: string[];
  writeRoutes: string[];
}

const register = JSON.parse(
  readFileSync(resolve(process.cwd(), 'reference/capabilities.json'), 'utf8'),
) as { capabilities: RegisterCapability[] };

/**
 * Observed state complete enough that nothing blocks merely for not having
 * been read. Anything that does block is then blocking for a reason worth
 * reporting, which is what these cases are about.
 */
const STRUCTURE: RepoStructure = {
  rulesets: [],
  branchProtection: { main: null },
  branches: { develop: true },
  collaborators: {},
  invitations: {},
  teamAccess: {},
  labels: {},
  milestones: {},
  propertyValues: {},
  environments: [],
  actionsPermissions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
  actionsOidc: { use_default: true },
  actionsCacheStorage: { max_cache_size_gb: 10 },
  actionsVariables: [],
  actionsSecrets: [],
  workflowPolicies: [],
  dependabotSecrets: [],
  codespacesSecrets: [],
  pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: false },
  pullRequestCapBypass: [],
  copilotCodeReview: {
    review_effort: { configured: null, effective: 'low' },
    available_review_efforts: ['low'],
    severity_filter: 'no_filter',
    custom_instructions_enabled: true,
    mcp_enabled: false,
    cross_repo_context_enabled: false,
  },
  webhooks: [],
  autolinks: [],
  pages: false,
  deployKeys: [],
  files: { '.github/x.yml': true },
  seedFiles: { '/tmp/new.yml': { size: 1, sha256: '0'.repeat(64) } },
  resolved: new Map([['user:hector', 1]]),
};

const SETTINGS: Record<string, unknown> = {
  'features.issues': true,
  'features.wiki': true,
  'features.projects': true,
  'features.discussions': false,
  'features.sponsorships': false,
  'features.pull_requests': true,
  'merge.allow_squash': true,
  'repo.description': null,
  'repo.homepage': null,
  'repo.topics': [],
  'repo.allow_forking': true,
  'repo.web_commit_signoff_required': false,
  'repo.issue_creation': 'ALL',
  'repo.pull_request_creation': 'ALL',
  'repo.template': false,
  'security.vulnerability_alerts': false,
  'security.automated_security_fixes': false,
  'security.private_vulnerability_reporting': false,
  'security.secret_scanning': false,
  'security.secret_scanning_push_protection': false,
  'security.code_scanning_default_setup': false,
  'security.immutable_releases': false,
};

function repo(visibility: 'public' | 'private'): RepoDetail {
  return {
    name: 'thing',
    visibility,
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
    nodeId: 'R_abc',
    settings: SETTINGS as RepoDetail['settings'],
    structure: STRUCTURE,
    workflowsUploadingCodeScanning: undefined,
    dependabotRunner: { type: 'labeled', label: 'deps' },
    aiScan: { pull_requests: false },
  } as RepoDetail;
}

/**
 * One policy fragment per capability, chosen to actually produce a change so
 * that "did not block" is a statement about the capability rather than about
 * a policy that asked for nothing.
 */
const EXERCISES: Readonly<Record<string, { policy: PolicySet; key: string }>> = {
  'repository-features': { policy: { features: { issues: false } }, key: 'features.issues' },
  'repository-discussions': {
    policy: { features: { discussions: true } },
    key: 'features.discussions',
  },
  'repository-graphql-settings': {
    policy: { features: { sponsorships: true } },
    key: 'features.sponsorships',
  },
  'merge-settings': { policy: { merge: { allow_squash: false } }, key: 'merge.allow_squash' },
  'repository-metadata': { policy: { repo: { description: 'set' } }, key: 'repo.description' },
  'repository-topics': { policy: { repo: { topics: ['a'] } }, key: 'repo.topics' },
  'repository-guarded-changes': { policy: { repo: { template: true } }, key: 'repo.template' },
  'vulnerability-alerts': {
    policy: { security: { vulnerability_alerts: true } },
    key: 'security.vulnerability_alerts',
  },
  'automated-security-fixes': {
    policy: { security: { automated_security_fixes: true } },
    key: 'security.automated_security_fixes',
  },
  'private-vulnerability-reporting': {
    policy: { security: { private_vulnerability_reporting: true } },
    key: 'security.private_vulnerability_reporting',
  },
  'secret-scanning-settings': {
    policy: { security: { secret_scanning: true } },
    key: 'security.secret_scanning',
  },
  'code-scanning-default-setup': {
    policy: { security: { code_scanning_default_setup: true } },
    key: 'security.code_scanning_default_setup',
  },
  'dependabot-runner': {
    policy: { security: { dependabot_runner: { type: 'standard' } } },
    key: 'security.dependabot_runner',
  },
  'code-scanning-ai-scan': {
    policy: { security: { ai_scan: { pull_requests: true } } },
    key: 'security.ai_scan.pull_requests',
  },
  'immutable-releases': {
    policy: { security: { immutable_releases: true } },
    key: 'security.immutable_releases',
  },
  'default-branch-rename': {
    policy: { default_branch: { name: 'trunk', rename_from: ['main'] } },
    key: 'default_branch.name',
  },
  'ensured-branches': { policy: { ensure_branches: ['fresh'] }, key: 'ensure_branches.fresh' },
  'branch-protection': {
    policy: { branch_protection: [{ branch: 'main', enforce_admins: true }] },
    key: 'branch_protection.main',
  },
  'repository-rulesets': {
    policy: { rulesets: [{ name: 'protect', target_branches: ['main'], block_deletion: true }] },
    key: 'rulesets.protect',
  },
  'ruleset-bypass-actors': {
    policy: {
      rulesets: [{ name: 'protect', target_branches: ['main'], bypass: [{ users: ['hector'] }] }],
    },
    key: 'rulesets.protect',
  },
  'ruleset-required-workflows': {
    policy: {
      rulesets: [
        {
          name: 'protect',
          target_branches: ['main'],
          required_workflows: [{ path: 'ci.yml', repository_id: 9 }],
        },
      ],
    },
    key: 'rulesets.protect',
  },
  'repository-collaborators': {
    policy: { access: { users: { hector: 'write' } } },
    key: 'access.users.hector',
  },
  'team-repository-access': {
    policy: { access: { teams: { reviewers: 'write' } } },
    key: 'access.teams.reviewers',
  },
  'repository-labels': { policy: { labels: [{ name: 'bug' }] }, key: 'labels.bug' },
  'repository-milestones': { policy: { milestones: [{ title: 'v1' }] }, key: 'milestones.v1' },
  'repository-property-values': {
    policy: { properties: { team: 'platform' } },
    key: 'properties.team',
  },
  'deployment-environments': {
    policy: { environments: [{ name: 'prod' }] },
    key: 'environments.prod',
  },
  'deployment-environment-team-reviewers': {
    policy: { environments: [{ name: 'prod', team_reviewers: ['core'] }] },
    key: 'environments.prod',
  },
  'deployment-environment-variables': {
    policy: { environments: [{ name: 'prod', variables: { REGION: 'eu' } }] },
    key: 'environments.prod.variables.REGION',
  },
  'deployment-environment-secrets': {
    policy: {
      environments: [{ name: 'prod', secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_TOKEN' } } }],
    },
    key: 'environments.prod.secrets.TOKEN',
  },
  'repository-actions': {
    policy: { actions: { sha_pinning_required: true } },
    key: 'actions.sha_pinning_required',
  },
  'repository-actions-policies': {
    policy: { actions_policies: [{ name: 'trusted', allowed_events: ['push'] }] },
    key: 'actions_policies.trusted',
  },
  'repository-actions-cache-storage': {
    policy: { actions: { cache: { size_gb: 5 } } },
    key: 'actions.cache.size_gb',
  },
  'repository-actions-oidc': {
    policy: { actions: { oidc_subject: { immutable: true } } },
    key: 'actions.oidc_subject.immutable',
  },
  'repository-actions-variables': {
    policy: { actions: { variables: { REGION: 'eu' } } },
    key: 'actions.variables.REGION',
  },
  'repository-actions-secrets': {
    policy: { actions: { secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_TOKEN' } } } },
    key: 'actions.secrets.TOKEN',
  },
  'repository-dependabot-secrets': {
    policy: { dependabot: { secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_TOKEN' } } } },
    key: 'dependabot.secrets.TOKEN',
  },
  'repository-codespaces-secrets': {
    policy: { codespaces: { secrets: { TOKEN: { from_env: 'OCTOFORM_SECRET_TOKEN' } } } },
    key: 'codespaces.secrets.TOKEN',
  },
  'repository-copilot-code-review': {
    policy: { copilot: { code_review: { mcp: true } } },
    key: 'copilot.code_review.mcp',
  },
  'repository-pull-request-cap': {
    policy: { interactions: { pull_request_cap: { enabled: true } } },
    key: 'interactions.pull_request_cap.enabled',
  },
  'repository-webhooks': {
    policy: { webhooks: [{ url: 'https://hook.example.com/', events: ['push'] }] },
    key: 'webhooks.https://hook.example.com/',
  },
  'repository-autolinks': {
    policy: { autolinks: [{ prefix: 'TICKET-', url: 'https://tickets.example.com/<num>' }] },
    key: 'autolinks.TICKET-',
  },
  'repository-deploy-keys': {
    policy: { deploy_keys: [{ title: 'Build', key: BUILD_KEY }] },
    key: `deploy_keys.${fingerprint(BUILD_KEY)}`,
  },
  'repository-pages': { policy: { pages: { build: 'workflow' } }, key: 'pages' },
  'create-if-missing-files': {
    policy: { files: [{ path: 'new.yml', from: '/tmp/new.yml', mode: 'create-if-missing' }] },
    key: 'files.new.yml',
  },
};

/**
 * Capabilities no repository policy expresses: discovery, classification and
 * the audit expectations, which describe how repositories are found and sorted
 * rather than anything planned against one.
 */
const NOT_PLANNED_PER_REPOSITORY: ReadonlySet<string> = new Set([
  /**
   * Planned against the owner rather than a repository, so there is no
   * repository to plan them on. Their own cases live in organization.test.ts,
   * properties.definitions.test.ts, organization-rulesets.test.ts and
   * organization-actions.test.ts, organization-secrets.test.ts, dependabot.test.ts, webhooks.test.ts
   * and organization-security.test.ts.
   */
  'organization-actions',
  'organization-actions-policies',
  'organization-runner-groups',
  'organization-actions-variables',
  'organization-actions-secrets',
  'organization-dependabot-secrets',
  'organization-dependabot-repository-access',
  'organization-codespaces-secrets',
  'organization-copilot-code-review',
  'organization-pull-request-cap',
  'organization-webhooks',
  'organization-security-configurations',
  'organization-ai-scan',
  'organization-immutable-releases',
  'organization-push-protection-patterns',
  'organization-profile',
  'organization-member-policies',
  'organization-property-definitions',
  'organization-rulesets',
  'organization-teams',
  'organization-role-assignment',
  'team-membership',
  'organization-member-inventory',
  'organization-membership-commands',
  'workflow-operations',
  'workflow-run-operations',
  'runner-operations',
  'webhook-delivery-operations',
  'interaction-limit-operations',
  'organization-app-inventory',
  'personal-access-token-governance',
  'audit-expectations',
  'authenticated-identity',
  'owner-kind',
  'repository-inventory',
  'repository-classification',
  'organization-custom-properties',
]);

function planned(
  policy: PolicySet,
  ownerKind: OwnerKind,
  visibility: 'public' | 'private',
): Change[] {
  const options: PlanOptions = {
    rulesetCapability: capability('supported', 'assumed in this suite', 'permission'),
    ownerKind,
  };
  return planRepo('account', repo(visibility), policy, options);
}

for (const entry of register.capabilities) {
  if (NOT_PLANNED_PER_REPOSITORY.has(entry.id)) continue;
  const exercise = EXERCISES[entry.id];
  if (!exercise) continue;

  const organisationOnly = !entry.ownerKinds.includes('personal');

  for (const visibility of ['public', 'private'] as const) {
    test(`${entry.id}: personal + ${visibility} agrees with the register`, () => {
      const change = planned(exercise.policy, 'user', visibility).find(
        (candidate) => candidate.key === exercise.key,
      );

      assert.ok(change, `nothing was planned for ${exercise.key}, so the case proves nothing`);
      if (organisationOnly) {
        assert.ok(
          change.blocked,
          'the register says this needs an organisation, so a personal repository must be told why',
        );
      } else {
        assert.equal(
          change.blocked,
          undefined,
          'the register says this works on a personal repository',
        );
      }
    });

    test(`${entry.id}: organization + ${visibility} is never blocked by owner kind`, () => {
      const change = planned(exercise.policy, 'org', visibility).find(
        (candidate) => candidate.key === exercise.key,
      );

      assert.ok(change, `nothing was planned for ${exercise.key}, so the case proves nothing`);
      assert.doesNotMatch(
        String(change.blocked ?? ''),
        /personal (repository|account)/u,
        'an organisation cannot be refused for not being one',
      );
    });
  }
}

test('rulesets on a private repository need evidence before anything is attempted', () => {
  const changes = planRepo(
    'account',
    repo('private'),
    EXERCISES['repository-rulesets']?.policy ?? {},
    {
      rulesetCapability: capability('forbidden', 'no evidence in this fixture', 'permission'),
      ownerKind: 'user',
    },
  );

  assert.equal(changes.length, 1);
  assert.match(String(changes[0]?.blocked), /no evidence in this fixture/u);
});

test('a public repository never needs that evidence', () => {
  const changes = planRepo(
    'account',
    repo('public'),
    EXERCISES['repository-rulesets']?.policy ?? {},
    {
      rulesetCapability: capability('forbidden', 'no evidence in this fixture', 'permission'),
      ownerKind: 'user',
    },
  );

  assert.equal(changes[0]?.blocked, undefined);
});

test('every capability a repository policy can express has a fixture', () => {
  const missing = register.capabilities
    .map((entry) => entry.id)
    .filter((id) => !NOT_PLANNED_PER_REPOSITORY.has(id))
    .filter((id) => !(id in EXERCISES));

  assert.deepEqual(
    missing,
    [],
    'a published capability with no fixture is a claim about behaviour that nothing checks',
  );
});

/**
 * The one capability the register records as absent.
 *
 * Every fine-grained personal access token endpoint states that only GitHub
 * Apps can use it, and octoform authenticates with a personal access token.
 * The register says so, and this holds the two halves of that statement
 * together: if octoform ever grows GitHub App authentication and wires one of
 * these routes up, the note has to be revisited rather than left contradicting
 * the code.
 */
test('the token endpoints the register calls unavailable are not used anywhere', () => {
  const entry = register.capabilities.find(
    (capability) => capability.id === 'personal-access-token-governance',
  );

  assert.ok(entry, 'the register must keep stating why this is unavailable');
  assert.equal(entry.support, 'unsupported');
  assert.deepEqual([...entry.readRoutes, ...entry.writeRoutes], []);

  const used = register.capabilities.flatMap((capability) => [
    ...capability.readRoutes,
    ...capability.writeRoutes,
  ]);
  assert.deepEqual(
    used.filter((route) => route.includes('personal-access-token')),
    [],
  );
});
