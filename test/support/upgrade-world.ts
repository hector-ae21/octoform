/**
 * The GitHub the configurations of earlier versions are planned against. It
 * holds state that the newer meanings of a key would read differently. Every
 * name in it is invented.
 */

import type { FakeOwner, FakeRepository } from './fake-github.js';

const settings = {
  has_issues: false,
  has_wiki: true,
  has_projects: true,
  has_discussions: false,
  allow_squash_merge: false,
  allow_merge_commit: true,
  allow_rebase_merge: true,
  allow_auto_merge: false,
  allow_update_branch: false,
  delete_branch_on_merge: false,
  squash_merge_commit_title: 'COMMIT_OR_PR_TITLE',
  squash_merge_commit_message: 'COMMIT_MESSAGES',
  merge_commit_title: 'MERGE_MESSAGE',
  merge_commit_message: 'PR_TITLE',
  description: 'Old words',
  homepage: '',
  topics: ['old'],
  allow_forking: true,
  web_commit_signoff_required: false,
  is_template: false,
  security_and_analysis: {
    secret_scanning: { status: 'disabled' },
    secret_scanning_push_protection: { status: 'disabled' },
    code_security: { status: 'disabled' },
    secret_scanning_non_provider_patterns: { status: 'disabled' },
    secret_scanning_ai_detection: { status: 'disabled' },
    secret_scanning_delegated_alert_dismissal: { status: 'disabled' },
    secret_scanning_delegated_bypass: { status: 'disabled' },
  },
};

const stored = {
  updated_at: '2019-01-01T00:00:00Z',
  encrypted_value: '',
  key_id: 'old',
};

const hook = (id: number, url: string) => ({
  id,
  active: true,
  events: ['push'],
  updated_at: '2019-01-01T00:00:00Z',
  config: { url, content_type: 'form', insecure_ssl: '0', secret: 'old' },
});

function repository(over: Partial<FakeRepository> = {}): FakeRepository {
  return {
    properties: {},
    rulesets: [],
    copilotCodeReview: {
      review_effort: { configured: null, effective: 'low' },
      available_review_efforts: ['low', 'high', 'max'],
      severity_filter: 'no_filter',
      custom_instructions_enabled: true,
      mcp_enabled: false,
      cross_repo_context_enabled: false,
    },
    pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: true },
    pullRequestCapBypass: ['old'],
    ...over,
    settings: { ...settings, ...over.settings },
  };
}

/** A private repository with something stored for most families. */
function app(): FakeRepository {
  return repository({
    settings: { visibility: 'private', private: true, default_branch: 'master' },
    properties: { 'project-type': 'library' },
    files: { 'package.json': '{"private":true}' },
    collaborators: { eli: 'write' },
    labels: [
      { name: 'maintenance', color: 'cccccc', description: null },
      { name: 'obsolete', color: 'cccccc', description: null },
    ],
    milestones: [{ number: 1, title: 'Before', state: 'open', description: null }],
    environments: [
      {
        name: 'production',
        protection_rules: [
          {
            type: 'required_reviewers',
            prevent_self_review: false,
            reviewers: [{ type: 'User', reviewer: { id: 600, login: 'dana' } }],
          },
          { type: 'wait_timer', wait_timer: 30 },
        ],
        deployment_branch_policy: { protected_branches: true, custom_branch_policies: false },
      },
      {
        name: 'staging',
        protection_rules: [],
        deployment_branch_policy: { protected_branches: true, custom_branch_policies: false },
      },
      {
        name: 'audited',
        protection_rules: [
          {
            type: 'required_reviewers',
            prevent_self_review: false,
            reviewers: [{ type: 'User', reviewer: { id: 600, login: 'dana' } }],
          },
        ],
        deployment_branch_policy: null,
      },
      { name: 'old', protection_rules: [], deployment_branch_policy: null },
    ],
    secrets: ['API_TOKEN', 'OLD_TOKEN'].map((name) => ({ name, ...stored })),
    dependabotSecrets: [{ name: 'GONE', ...stored }],
    codespacesSecrets: [{ name: 'GONE', ...stored }],
    hooks: [
      hook(1, 'https://old.example.com/github'),
      hook(2, 'https://gone.example.com/github'),
      hook(3, 'https://unsigned.example.com/github'),
    ],
    autolinks: [
      {
        id: 1,
        key_prefix: 'OLD-',
        url_template: 'https://old.example.com/<num>',
        is_alphanumeric: true,
      },
    ],
  });
}

function organization(): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {
      name: 'Old',
      description: null,
      company: '',
      blog: '',
      location: '',
      email: '',
      twitter_username: null,
      default_repository_permission: 'write',
      members_can_create_repositories: true,
      members_can_create_public_repositories: true,
      members_can_create_private_repositories: true,
      members_can_create_internal_repositories: true,
      members_can_fork_private_repositories: true,
      members_can_create_pages: true,
      members_can_create_public_pages: true,
      members_can_create_private_pages: true,
      web_commit_signoff_required: false,
      deploy_keys_enabled_for_repositories: true,
      has_organization_projects: true,
      has_repository_projects: true,
    },
    repos: {
      app: app(),
      site: repository({ settings: { visibility: 'public' } }),
      legacy: repository({
        pages: {
          build_type: 'legacy',
          source: { branch: 'gh-pages', path: '/' },
          cname: null,
          https_enforced: true,
        },
      }),
      scratch: repository(),
    },
    properties: { retired: { value_type: 'string' } },
    rulesets: [],
    teams: {
      platform: { id: 40, name: 'platform', members: {} },
      makers: { id: 41, name: 'makers', members: {} },
      stale: { id: 42, name: 'stale', members: {} },
    },
    roles: [
      { id: 8, name: 'Auditor', users: [], teams: [] },
      { id: 9, name: 'security_manager', users: [], teams: [] },
    ],
    members: ['dana', 'eli'],
    secrets: [{ name: 'OLD', visibility: 'all', ...stored }],
    codespacesSecrets: [{ name: 'OLD', visibility: 'all', ...stored }],
    runnerGroups: [{ id: 1, name: 'old-group', visibility: 'all' }],
    variables: [{ name: 'OLD_NAME', value: 'gone', visibility: 'all' }],
    securityConfigurations: [
      {
        id: 1,
        name: 'Old baseline',
        target_type: 'organization',
        held: {
          description: 'Old words',
          enforcement: 'unenforced',
          advanced_security: 'disabled',
          dependency_graph: 'disabled',
          dependabot_alerts: 'disabled',
          secret_scanning: 'disabled',
          private_vulnerability_reporting: 'disabled',
        },
      },
      { id: 2, name: 'Old', target_type: 'organization', held: {} },
    ],
    patterns: {
      pattern_config_version: 'v1',
      provider_pattern_overrides: [{ token_type: 'github_token', setting: 'not-set' }],
      custom_pattern_overrides: [],
    },
    copilotEffort: {
      default_review_effort: {
        configured: 'low',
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
      configured_by: 'coding_agent',
    },
    pullRequestCap: { enabled: true, max_open_pull_requests: 10, include_drafts: false },
  };
}

/** The accounts the upgrade fixtures declare, and the state the fake starts from. */
export function upgradeWorld(): {
  owners: Record<string, FakeOwner>;
  users: Record<string, number>;
  apps: Record<string, number>;
} {
  return {
    owners: {
      acme: organization(),
      solo: {
        ...organization(),
        id: 77,
        kind: 'user',
        repos: { tool: repository(), 'private-notes': repository() },
      },
    },
    users: { dana: 600, eli: 601 },
    apps: { helper: 700 },
  };
}
