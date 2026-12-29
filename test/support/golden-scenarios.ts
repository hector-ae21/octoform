/**
 * The configurations and starting states the golden files are recorded from.
 * Every name in them is invented.
 */

import type { FakeOwner, FakeRepository, FakeState } from './fake-github.js';
import { publicKeyLine } from './public-keys.js';

/** One configuration, the GitHub it meets, and what else to record about it. */
export interface Scenario {
  name: string;
  config: string;
  owners: Record<string, FakeOwner>;
  /** Parts of the fake's state besides its owners. */
  state?: Partial<Pick<FakeState, 'actor' | 'failures' | 'users' | 'apps'>>;
  /** Files beside the configuration, by name. */
  files?: Record<string, string>;
  /** Commands besides `plan` and `apply`, run and recorded after them. */
  commands?: string[][];
  /** Variables set for every run of the scenario. */
  env?: Record<string, string>;
}

function repository(over: Partial<FakeRepository> = {}): FakeRepository {
  return { properties: {}, rulesets: [], ...over, settings: { ...over.settings } };
}

function organization(
  id: number,
  repos: Record<string, FakeRepository>,
  over: Partial<FakeOwner> = {},
): FakeOwner {
  return {
    id,
    kind: 'org',
    settings: {},
    repos,
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
    ...over,
  };
}

const team = (id: number, name: string, members: Record<string, string> = {}) => ({
  id,
  name,
  members,
});

const drifted = {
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
  visibility: 'public',
  is_template: false,
  security_and_analysis: {
    secret_scanning: { status: 'disabled' },
    secret_scanning_push_protection: { status: 'disabled' },
  },
};

const repositorySettings: Scenario = {
  name: 'repository-settings',
  config: `version: 1
owners:
  acme:
    defaults:
      features: { issues: true, wiki: false, projects: false, discussions: true, sponsorships: true, pull_requests: false }
      merge:
        allow_squash: true
        allow_merge_commit: false
        allow_rebase: false
        allow_auto_merge: true
        allow_update_branch: true
        delete_branch_on_merge: true
        squash_title: PR_TITLE
        squash_message: PR_BODY
        merge_commit_title: PR_TITLE
        merge_commit_message: PR_BODY
      repo:
        description: Governed
        homepage: https://example.org
        topics: [one, two]
        allow_forking: false
        web_commit_signoff_required: true
        issue_creation: COLLABORATORS_ONLY
        pull_request_creation: COLLABORATORS_ONLY
        visibility: private
        template: true
      security:
        vulnerability_alerts: true
        automated_security_fixes: true
        private_vulnerability_reporting: true
        secret_scanning: true
        secret_scanning_push_protection: true
        code_scanning_default_setup: true
        immutable_releases: true
`,
  owners: {
    acme: organization(11, {
      alpha: repository({ settings: drifted }),
      beta: repository({
        settings: { ...drifted, has_wiki: false, description: 'Governed' },
        toggles: { 'vulnerability-alerts': true, 'immutable-releases': true },
        codeScanning: true,
      }),
    }),
  },
};

const renamesAndBranches: Scenario = {
  name: 'renames-and-branches',
  config: `version: 1
owners:
  acme:
    repos:
      old-name:
        repo: { name: new-name, rename_from: [old-name] }
        default_branch: { name: main, rename_from: [master] }
        ensure_branches: [develop, release]
        features: { wiki: false }
      steady:
        default_branch: { name: main, rename_from: [trunk] }
      unnamed:
        repo: { name: other }
`,
  owners: {
    acme: organization(11, {
      'old-name': repository({
        settings: { default_branch: 'master', has_wiki: true },
        branches: ['release'],
        files: { '.github/workflows/ci.yml': 'on: { push: { branches: [master] } }\n' },
      }),
      steady: repository({ settings: { default_branch: 'legacy' } }),
      unnamed: repository(),
    }),
  },
};

const archiving: Scenario = {
  name: 'archiving',
  config: `version: 1
owners:
  acme:
    repos:
      retiring:
        repo: { archived: true, description: Last words }
      reviving:
        repo: { archived: false, description: Back again }
`,
  owners: {
    acme: organization(11, {
      retiring: repository({ settings: { description: 'Old' } }),
      reviving: repository({ settings: { archived: true, description: 'Old' } }),
      dormant: repository({ settings: { archived: true } }),
    }),
  },
};

const properties: Scenario = {
  name: 'properties-and-types',
  config: `version: 1
owners:
  acme:
    classify:
      property: kind
      rules:
        - when: { file_exists: package.json, json: { private: true }, visibility: public }
          type: service
        - when: { file_exists: docs.md }
          type: docs
    audit:
      require_description: { visibility: public }
      require_topics: { visibility: public }
      max_topics: 1
      require_type: true
    organization:
      properties:
        kind: { value_type: single_select, allowed_values: [service, docs] }
        tier:
          value_type: single_select
          description: How closely it is watched
          required: true
          default_value: bronze
          allowed_values: [bronze, silver, gold]
          values_editable_by: org_actors
          require_explicit_values: true
        notes: { value_type: string, description: Free text }
        retired: { value_type: string, mode: absent }
    defaults:
      properties: { tier: gold }
    types:
      service:
        features: { wiki: false }
      docs:
        features: { wiki: true }
    repos:
      alpha: { type: service }
      gamma: { type: docs }
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({ settings: { has_wiki: true } }),
        beta: repository({ files: { 'package.json': '{"private":true}' } }),
        gamma: repository({
          settings: { topics: ['a', 'b'], description: 'Docs' },
          properties: { tier: 'gold', kind: 'docs' },
        }),
      },
      {
        properties: {
          notes: { value_type: 'string', description: 'Old', regex: '^[a-z ]*$' },
          retired: { value_type: 'string' },
        },
      },
    ),
  },
  commands: [['audit'], ['classify'], ['classify', '--apply'], ['properties', 'sync']],
};

const repositoryRulesets: Scenario = {
  name: 'repository-rulesets',
  config: `version: 1
owners:
  acme:
    defaults:
      rulesets:
        - name: everything
          target_branches: [main, '~DEFAULT_BRANCH']
          exclude: [main-old]
          enforcement: evaluate
          bypass:
            - mode: pull_request
              users: [dana]
              teams: [reviewers]
              apps: [helper]
              roles: [5]
              organization_admins: true
            - mode: exempt
              deploy_keys: true
          require_pull_request: true
          required_approvals: 2
          dismiss_stale_reviews: true
          require_code_owner_review: true
          require_last_push_approval: true
          require_thread_resolution: true
          allowed_merge_methods: [squash]
          required_checks: [build, test]
          strict_required_checks: true
          checks_not_enforced_on_create: true
          required_deployments: [staging]
          block_creation: true
          block_update: true
          allow_fetch_and_merge: true
          block_deletion: true
          block_force_push: true
          require_linear_history: true
          require_signatures: true
          merge_queue:
            merge_method: SQUASH
            grouping_strategy: ALLGREEN
            max_entries_to_build: 5
            max_entries_to_merge: 4
            min_entries_to_merge: 1
            min_entries_to_merge_wait_minutes: 5
            check_response_timeout_minutes: 60
          required_code_scanning:
            - { tool: Scanner, alerts_threshold: errors, security_alerts_threshold: high_or_higher }
          require_license_compliance_scanning: true
          copilot_code_review: { review_draft_pull_requests: true, review_on_push: true }
          commit_message_pattern: { operator: starts_with, pattern: 'feat', negate: false, name: prefix }
          commit_author_email_pattern: { operator: ends_with, pattern: '@example.org' }
          committer_email_pattern: { operator: contains, pattern: example }
          branch_name_pattern: { operator: regex, pattern: '^[a-z]+$', negate: true }
          required_workflows:
            - { path: .github/workflows/gate.yml, repository: acme/shared, ref: main, sha: abc123 }
            - { path: .github/workflows/scan.yml, repository_id: 42 }
          workflows_not_enforced_on_create: true
        - name: releases
          target_tags: ['v*']
          tag_name_pattern: { operator: starts_with, pattern: v }
          block_deletion: true
        - name: pushes
          target_pushes: true
          restricted_file_paths: ['secrets/**']
          restricted_file_extensions: ['.pem']
          max_file_size: 10
          max_file_path_length: 200
        - name: kept
          target_branches: [main]
          required_approvals: 1
          required_checks: [build]
        - name: unmatched-actor
          target_branches: [main]
          bypass: [{ users: [nobody-here], teams: [missing] }]
        - name: aimless
          block_deletion: true
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          rulesets: [
            {
              id: 7,
              name: 'kept',
              target: 'branch',
              enforcement: 'disabled',
              conditions: {
                ref_name: { include: ['refs/heads/main'], exclude: ['refs/heads/skip'] },
              },
              bypass_actors: [{ actor_type: 'Team', actor_id: 110, bypass_mode: 'always' }],
              rules: [
                {
                  type: 'pull_request',
                  parameters: {
                    required_approving_review_count: 0,
                    required_reviewers: [{ minimum_approvals: 1 }],
                  },
                },
                {
                  type: 'required_status_checks',
                  parameters: {
                    required_status_checks: [{ context: 'build', integration_id: 15 }],
                  },
                },
                { type: 'non_fast_forward' },
                { type: 'something_new', parameters: { depth: 1 } },
              ],
            },
          ],
        }),
        shared: repository({ settings: { id: 900 } }),
      },
      { teams: { reviewers: team(110, 'reviewers') } },
    ),
  },
  state: { users: { 'nobody-else': 601, dana: 600 }, apps: { helper: 700 } },
};
repositoryRulesets.state = {
  ...repositoryRulesets.state,
  failures: { 'GET /users/nobody-here': 404 },
};

const organizationRulesets: Scenario = {
  name: 'organization-rulesets',
  config: `version: 1
owners:
  acme:
    organization:
      rulesets:
        - name: by-name
          target_branches: [main]
          repositories: { include: ['~ALL'], exclude: [sandbox], protected: true }
          bypass: [{ teams: [reviewers], organization_admins: true }]
          required_approvals: 1
        - name: by-property
          target_branches: [main]
          enforcement: disabled
          repositories:
            properties: [{ name: tier, values: [gold, silver], source: custom }]
            exclude_properties: [{ name: visibility, values: [public], source: system }]
          block_force_push: true
        - name: unchanged-selection
          target_branches: [main]
          repositories: { include: [alpha] }
          block_deletion: true
        - name: unaimed
          target_branches: [main]
          block_deletion: true
`,
  owners: {
    acme: organization(
      11,
      {},
      {
        teams: { reviewers: team(110, 'reviewers') },
        rulesets: [
          {
            id: 5,
            name: 'unchanged-selection',
            target: 'branch',
            enforcement: 'active',
            conditions: {
              ref_name: { include: ['refs/heads/main'], exclude: [] },
              repository_name: { include: ['beta'], exclude: [] },
            },
            rules: [{ type: 'deletion' }, { type: 'something_new' }],
          },
        ],
      },
    ),
  },
};

const actionsPolicies: Scenario = {
  name: 'actions-policies',
  config: `version: 1
owners:
  acme:
    organization:
      actions_policies:
        - name: everywhere
          enforcement: active
          workflows: ['~ALL']
          exclude_workflows: ['.github/workflows/legacy.yml']
          allowed_events: [push, pull_request]
          allowed_actors: { teams: [reviewers], roles: [5] }
          require_lockfile: true
          repositories: { include: ['~ALL'] }
    defaults:
      actions_policies:
        - name: trusted-events
          enforcement: disabled
          workflows: ['.github/workflows/ci.yml']
          exclude_workflows: ['.github/workflows/old.yml']
          allowed_events: [push]
          allowed_actors:
            users: [dana, nobody-here]
            teams: [reviewers]
            apps: [helper]
        - name: kept
          require_lockfile: false
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          actionsPolicies: [
            {
              id: 6,
              name: 'kept',
              target: 'actions',
              enforcement: 'active',
              conditions: { workflow_path: { include: ['~ALL'], exclude: [] } },
              rules: [{ type: 'require_lockfile' }, { type: 'something_new' }],
            },
          ],
        }),
      },
      { teams: { reviewers: team(110, 'reviewers') } },
    ),
  },
  state: {
    users: { dana: 600 },
    apps: { helper: 700 },
    failures: { 'GET /users/nobody-here': 404 },
  },
};

const branchProtection: Scenario = {
  name: 'branch-protection',
  config: `version: 1
owners:
  acme:
    defaults:
      branch_protection:
        - branch: main
          required_checks: [build, lint]
          strict_required_checks: true
          enforce_admins: true
          require_pull_request: true
          required_approvals: 2
          dismiss_stale_reviews: true
          require_code_owner_review: true
          require_last_push_approval: true
          dismissal_restrictions: { users: [dana], teams: [reviewers], apps: [helper] }
          bypass_pull_request_allowances: { users: [dana], teams: [], apps: [] }
          restrict_pushes: { users: [], teams: [reviewers], apps: [] }
          require_linear_history: true
          allow_force_pushes: false
          allow_deletions: false
          block_creations: true
          require_conversation_resolution: true
          lock_branch: false
          allow_fork_syncing: true
          require_signatures: true
        - branch: ghost
          enforce_admins: true
`,
  owners: {
    acme: organization(11, {
      alpha: repository(),
      beta: repository({
        protection: {
          main: {
            required_status_checks: {
              strict: false,
              contexts: ['build'],
              checks: [{ context: 'build', app_id: 15 }],
            },
            enforce_admins: { enabled: false },
            required_signatures: { enabled: false },
          },
        },
      }),
    }),
  },
};

const access: Scenario = {
  name: 'access',
  config: `version: 1
owners:
  acme:
    defaults:
      access:
        users:
          newcomer: write
          guest: read
          promoted: maintain
          leaving: none
          pending: admin
          withdrawn: none
          admin: read
        teams:
          builders: write
          reviewers: admin
          departing: none
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          collaborators: { promoted: 'read', leaving: 'write', admin: 'admin' },
          invitations: [
            { id: 31, login: 'pending', permissions: 'read' },
            { id: 32, login: 'withdrawn', permissions: 'write' },
          ],
          teams: { reviewers: 'push', departing: 'pull' },
        }),
      },
      { outsiders: ['guest'] },
    ),
  },
};

const labelsAndMilestones: Scenario = {
  name: 'labels-and-milestones',
  config: `version: 1
owners:
  acme:
    defaults:
      labels:
        - { name: bug, color: '#FF0000', description: Broken }
        - { name: feature, color: '00ff00' }
        - { name: chore, rename_from: [maintenance], mode: present }
        - { name: obsolete, mode: absent }
      milestones:
        - { title: First, description: The first one, due: '2030-01-31', state: open }
        - { title: Second, state: closed }
        - { title: Renamed, rename_from: [Before] }
        - { title: Dropped, mode: absent }
`,
  owners: {
    acme: organization(11, {
      alpha: repository({
        labels: [
          { name: 'bug', color: '000000', description: null },
          { name: 'maintenance', color: 'cccccc', description: null },
          { name: 'obsolete', color: 'cccccc', description: null, default: true },
        ],
        milestones: [
          { number: 1, title: 'Second', state: 'open', description: null },
          { number: 2, title: 'Before', state: 'open', description: null },
          { number: 3, title: 'Dropped', state: 'closed', description: null },
        ],
      }),
    }),
  },
};

const environmentsAndFiles: Scenario = {
  name: 'environments-and-files',
  config: `version: 1
owners:
  acme:
    defaults:
      environments:
        - { name: production, reviewers: [dana] }
        - { name: staging }
      files:
        - { path: LICENSE, from: seed.txt, mode: create-if-missing, message: 'chore: add license' }
        - { path: NOTICE, from: seed.txt, branch: main }
`,
  owners: {
    acme: organization(11, {
      alpha: repository({
        files: { NOTICE: 'kept\n' },
        environments: [
          {
            name: 'production',
            protection_rules: [
              { type: 'required_reviewers', prevent_self_review: true, reviewers: [] },
              { type: 'wait_timer', wait_timer: 30 },
            ],
            deployment_branch_policy: {
              protected_branches: true,
              custom_branch_policies: false,
            },
          },
        ],
      }),
    }),
  },
  files: { 'seed.txt': 'Seeded\n' },
  state: { users: { dana: 600 } },
};

const repositoryActions: Scenario = {
  name: 'repository-actions',
  config: `version: 1
owners:
  acme:
    defaults:
      actions:
        enabled: true
        allowed_actions: selected
        selected_actions: { github_owned: true, verified: false, patterns: ['acme/*'] }
        sha_pinning_required: true
        workflow_permissions: { default: read, can_approve_pull_requests: false }
        access_level: organization
        fork_pull_requests:
          approval: all_external_contributors
          private:
            run_workflows: true
            send_write_tokens: false
            send_secrets_and_variables: false
            require_approval: true
        retention_days: 30
        cache: { retention_days: 14, size_gb: 5 }
        oidc_subject: { use_default: false, claims: [repo, context], immutable: true }
        variables:
          NODE_VERSION: '24'
          REGION: { value: eu-west-1 }
          OLD_NAME: { mode: absent }
    repos:
      beta:
        actions: { retention_days: 400 }
`,
  owners: {
    acme: organization(11, {
      alpha: repository({
        settings: { private: true, visibility: 'private' },
        actions: { 'permissions/workflow': { default_workflow_permissions: 'write' } },
        variables: [
          { name: 'REGION', value: 'us-east-1' },
          { name: 'OLD_NAME', value: 'gone' },
          { name: 'UNDECLARED', value: 'kept' },
        ],
      }),
      beta: repository({
        actions: {
          permissions: { enabled: true, allowed_actions: 'selected' },
          'permissions/selected-actions': { patterns_allowed: ['other/*'] },
        },
      }),
    }),
  },
};

const repositoryEnvironments: Scenario = {
  name: 'repository-environments',
  config: `version: 1
owners:
  acme:
    defaults:
      environments:
        - name: production
          reviewers: [dana]
          team_reviewers: [platform]
          prevent_self_review: true
          wait_minutes: 10
          deploy_from: protected_branches
        - name: Release
          deploy_from:
            branches: [main, 'release/*']
            tags: ['v*']
          protection_apps: [my-gate-app]
          variables:
            REGION: eu-west-1
            OLD_NAME: { mode: absent }
        - name: preview
          deploy_from: any
        - name: build/linux
          protection_apps: [my-gate-app]
          variables: { REGION: eu-west-1 }
        - { name: old, mode: absent }
`,
  owners: {
    acme: {
      ...organization(11, {
        alpha: repository({
          environments: [
            {
              name: 'production',
              protection_rules: [
                {
                  type: 'required_reviewers',
                  prevent_self_review: false,
                  reviewers: [{ type: 'User', reviewer: { id: 700, login: 'sam' } }],
                },
              ],
              deployment_branch_policy: null,
            },
            {
              name: 'release',
              protection_rules: [],
              deployment_branch_policy: {
                protected_branches: false,
                custom_branch_policies: true,
              },
              branch_policies: [
                { id: 1, name: 'main', type: 'branch' },
                { id: 2, name: 'hotfix/*', type: 'branch' },
              ],
              protection_apps: [{ id: 3, enabled: true, app: { id: 9, slug: 'other-app' } }],
              variables: [
                { name: 'OLD_NAME', value: 'gone' },
                { name: 'UNDECLARED', value: 'kept' },
              ],
            },
            {
              name: 'preview',
              protection_rules: [],
              deployment_branch_policy: {
                protected_branches: false,
                custom_branch_policies: true,
              },
            },
            { name: 'old', protection_rules: [], deployment_branch_policy: null },
          ],
        }),
      }),
      teams: { platform: { id: 40, name: 'platform', members: {} } },
    },
  },
  state: { users: { dana: 600, sam: 700 }, apps: { 'my-gate-app': 8 } },
};

const organizationActions: Scenario = {
  name: 'organization-actions',
  config: `version: 1
owners:
  acme:
    organization:
      properties:
        team: { value_type: string }
      actions:
        enabled_repositories: selected
        repositories: [api, web]
        allowed_actions: selected
        selected_actions: { github_owned: true, verified: false, patterns: ['acme/*'] }
        sha_pinning_required: true
        workflow_permissions: { default: write, can_approve_pull_requests: false }
        fork_pull_requests:
          approval: all_external_contributors
          private: { run_workflows: true }
        retention_days: 30
        self_hosted_runners:
          enabled_repositories: selected
          repositories: [api]
        oidc_subject:
          claims: [repo, context, job_workflow_ref]
          immutable: true
          properties: [team]
        runner_groups:
          Production:
            visibility: selected
            repositories: [api]
            allows_public_repositories: false
            workflows: ['acme/deploy/.github/workflows/deploy.yml@refs/heads/main']
          build:
            visibility: selected
            repositories: [web]
          open: { workflows: [] }
          old-group: { mode: absent }
        variables:
          REGISTRY: { value: ghcr.io, visibility: selected, repositories: [api] }
          REGION: { value: eu-west-1, visibility: all }
          SHARED: { repositories: [api, web] }
          OLD_NAME: { mode: absent }
`,
  owners: {
    acme: {
      ...organization(11, { api: repository(), web: repository() }),
      oidcProperties: [{ custom_property_name: 'legacy', inclusion_source: 'organization' }],
      runnerGroups: [
        { id: 1, name: 'Default', visibility: 'all', default: true },
        { id: 2, name: 'production', visibility: 'all' },
        {
          id: 3,
          name: 'open',
          visibility: 'all',
          restricted_to_workflows: true,
          selected_workflows: ['acme/x/.github/workflows/x.yml@refs/heads/main'],
        },
        { id: 4, name: 'old-group', visibility: 'all' },
      ],
      variables: [
        { name: 'REGION', value: 'us-east-1', visibility: 'private' },
        { name: 'SHARED', value: 'x', visibility: 'selected', repositories: [11000] },
        { name: 'OLD_NAME', value: 'gone', visibility: 'all' },
        { name: 'UNDECLARED', value: 'kept', visibility: 'all' },
      ],
    },
  },
};

const missingSeedFile: Scenario = {
  name: 'missing-seed-file',
  config: `version: 1
owners:
  acme:
    defaults:
      features: { wiki: false }
      files: [{ path: LICENSE, from: absent.txt }]
`,
  owners: {
    acme: organization(11, { alpha: repository({ settings: { has_wiki: true } }) }),
  },
};

const organizationSettings: Scenario = {
  name: 'organization-settings',
  config: `version: 1
owners:
  acme:
    organization:
      profile:
        name: Acme
        description: Makes things
        company: Acme
        website: https://example.org
        location: Somewhere
        email: hello@example.org
        twitter_username: acme
      members:
        base_permission: read
        create_repositories: false
        create_public_repositories: false
        create_private_repositories: true
        create_internal_repositories: false
        fork_private_repositories: false
        create_pages: false
        create_public_pages: false
        create_private_pages: true
        web_commit_signoff_required: true
        deploy_keys_enabled: false
        organization_projects: false
        repository_projects: false
`,
  owners: {
    acme: organization(
      11,
      {},
      {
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
      },
    ),
  },
};

const teamsAndRoles: Scenario = {
  name: 'teams-membership-and-roles',
  config: `version: 1
owners:
  acme:
    organization:
      teams:
        platform:
          description: Platform
          privacy: closed
          notifications: false
          membership: { maintainers: [dana], members: [eli] }
        platform-oncall:
          parent: platform
          privacy: closed
          membership: { members: [dana] }
        builders:
          name: builders
          rename_from: [makers]
          membership: { members: [fay], maintainers: [admin], authoritative: true }
        legacy: { mode: absent }
        steady: { description: Steady, membership: { members: [gus] } }
      roles:
        Auditor: { teams: [platform], users: [eli] }
        Operator: { users: [admin], teams: [builders], authoritative: true }
        Unknown: { users: [dana] }
`,
  owners: {
    acme: organization(
      11,
      {},
      {
        teams: {
          makers: team(210, 'makers', { fay: 'maintainer', hal: 'member' }),
          legacy: team(220, 'legacy'),
          steady: { ...team(230, 'steady', { gus: 'member' }), description: 'Steady' },
        },
        roles: [
          { id: 8, name: 'Auditor', users: [], teams: [] },
          { id: 9, name: 'Operator', users: ['hal'], teams: ['steady'] },
        ],
      },
    ),
  },
};

const personalAccount: Scenario = {
  name: 'personal-account',
  config: `version: 1
owners:
  solo:
    organization:
      profile: { description: Mine }
      properties: { kind: { value_type: string } }
      rulesets: [{ name: all, target_branches: [main], repositories: { include: ['~ALL'] } }]
      teams: { core: { description: Core } }
      roles: { Auditor: { users: [dana] } }
    defaults:
      features: { wiki: false }
      properties: { kind: tool }
      access:
        users: { dana: write, eli: admin }
        teams: { core: write }
      rulesets:
        - name: own
          target_branches: [main]
          block_deletion: true
          bypass: [{ teams: [core], organization_admins: true }]
      labels: [{ name: bug, color: ff0000 }]
      milestones: [{ title: First }]
      merge: { delete_branch_on_merge: true }
      security: { vulnerability_alerts: true }
      repo: { description: Mine, topics: [tools] }
      default_branch: { name: main, rename_from: [master] }
      ensure_branches: [develop]
      branch_protection: [{ branch: main, enforce_admins: true }]
      environments: [{ name: production, reviewers: [solo] }]
      files: [{ path: LICENSE, from: seed.txt }]
    repos:
      finished:
        repo: { archived: true }
`,
  files: { 'seed.txt': 'Seeded\n' },
  owners: {
    solo: {
      ...organization(77, {
        tool: repository({ settings: { has_wiki: true, default_branch: 'master' } }),
        finished: repository({ settings: { has_wiki: false } }),
      }),
      kind: 'user',
    },
  },
  state: { actor: 'solo', users: { solo: 77 } },
};

const failures: Scenario = {
  name: 'blocked-and-failed-prerequisites',
  config: `version: 1
owners:
  acme:
    organization:
      teams:
        parent: { privacy: closed }
        child: { parent: parent, privacy: closed, membership: { members: [dana] } }
      roles:
        Auditor: { teams: [parent] }
    repos:
      reviving:
        repo: { archived: false, description: Back }
        features: { wiki: false }
      partial:
        merge: { squash_message: BLANK }
        features: { wiki: false, issues: true }
        repo: { topics: [kept] }
`,
  owners: {
    acme: organization(
      11,
      {
        partial: repository({ settings: { has_wiki: true, has_issues: false } }),
        reviving: repository({ settings: { archived: true, has_wiki: true } }),
      },
      { roles: [{ id: 8, name: 'Auditor', users: [], teams: [] }] },
    ),
  },
  state: {
    failures: {
      'POST /orgs/acme/teams': 500,
      'PATCH /repos/acme/reviving': 500,
      'PUT /repos/acme/partial/topics': 422,
    },
  },
};

const unreadable: Scenario = {
  name: 'unreadable-resources',
  config: `version: 1
owners:
  acme:
    organization:
      profile: { description: Governed }
      properties: { kind: { value_type: string } }
      teams: { core: { description: Core } }
      roles: { Auditor: { users: [dana] } }
      rulesets: [{ name: org, target_branches: [main], repositories: { include: ['~ALL'] } }]
    defaults:
      features: { wiki: false }
      security: { vulnerability_alerts: true, secret_scanning: true, immutable_releases: true }
      labels: [{ name: bug }]
      milestones: [{ title: First }]
      rulesets: [{ name: repo, target_branches: [main], block_deletion: true }]
      environments: [{ name: production }]
      access: { users: { dana: write }, teams: { core: write } }
      properties: { kind: tool }
      branch_protection: [{ branch: other, enforce_admins: true }]
      ensure_branches: [develop]
      files: [{ path: LICENSE, from: seed.txt }]
`,
  owners: {
    acme: organization(11, {
      alpha: repository({ settings: { has_wiki: true } }),
      broken: repository(),
    }),
  },
  files: { 'seed.txt': 'Seeded\n' },
  state: {
    failures: {
      'GET /orgs/acme/properties/schema': 403,
      'GET /orgs/acme/teams': 500,
      'GET /orgs/acme/organization-roles': 500,
      'GET /orgs/acme/rulesets': 500,
      'GET /repos/acme/alpha/vulnerability-alerts': 500,
      'GET /repos/acme/alpha/immutable-releases': 500,
      'GET /repos/acme/alpha/labels': 500,
      'GET /repos/acme/alpha/milestones': 500,
      'GET /repos/acme/alpha/rulesets': 500,
      'GET /repos/acme/alpha/environments': 500,
      'GET /repos/acme/alpha/collaborators': 500,
      'GET /repos/acme/alpha/teams': 500,
      'GET /repos/acme/alpha/properties/values': 500,
      'GET /repos/acme/alpha/branches/other/protection': 500,
      'GET /repos/acme/alpha/branches/develop': 500,
      'GET /repos/acme/alpha/contents/LICENSE': 500,
      'GET /repos/acme/broken': 500,
    },
  },
};

const severalOwners: Scenario = {
  name: 'several-owners',
  config: `version: 1
imports: [shared.yml]
policies:
  tidy:
    features: { projects: false }
defaults:
  policies: [tidy]
  features: { wiki: false }
exclude: { repos: [sandbox] }
owners:
  acme:
    types:
      service: { merge: { delete_branch_on_merge: true } }
    repos:
      alpha: { type: service, features: { wiki: true } }
      hands-off: { manage: false }
  globex:
    exclude: { repos: [private-notes] }
    organization:
      properties: { tier: { value_type: string } }
    defaults:
      properties: { tier: gold }
`,
  files: {
    'shared.yml': `defaults:
  features: { issues: true }
`,
  },
  owners: {
    acme: organization(11, {
      alpha: repository({ settings: { has_wiki: false, has_issues: false, has_projects: true } }),
      sandbox: repository({ settings: { has_wiki: true } }),
      'hands-off': repository({ settings: { has_wiki: true } }),
    }),
    globex: organization(12, {
      beta: repository({ settings: { has_wiki: true, has_issues: true, has_projects: false } }),
      gamma: repository({ settings: { has_wiki: true, has_issues: true, has_projects: false } }),
      'private-notes': repository({ settings: { has_wiki: true } }),
    }),
  },
};

const singleOwnerFile: Scenario = {
  name: 'single-owner-file',
  config: `version: 1
owner: acme
imports: [shared.yml]
policies:
  tidy: { features: { projects: false } }
exclude: { repos: [sandbox] }
organization:
  profile: { description: Governed }
classify:
  property: kind
  rules: [{ when: { file_exists: docs.md }, type: docs }]
audit:
  require_description: { visibility: public }
defaults:
  policies: [tidy]
types:
  docs: { features: { wiki: true } }
repos:
  alpha: { type: docs }
`,
  files: {
    'shared.yml': `defaults:
  features: { wiki: false }
`,
  },
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({ settings: { has_wiki: false, has_projects: true } }),
        beta: repository({ settings: { has_wiki: true, has_projects: true } }),
        sandbox: repository({ settings: { has_wiki: true } }),
      },
      { settings: { description: 'Old' } },
    ),
  },
  commands: [['audit']],
};

const secrets: Scenario = {
  name: 'secrets',
  env: { OCTOFORM_SECRET_DEPLOY: 'deploy-value', OCTOFORM_SECRET_API: 'api-value' },
  config: `version: 1
owners:
  acme:
    organization:
      actions:
        secrets:
          NPM_TOKEN:
            from_env: OCTOFORM_SECRET_DEPLOY
            updated_since: 2020-06-01
            visibility: selected
            repositories: [alpha]
          FRESH: { from_env: OCTOFORM_SECRET_API, visibility: all }
          OLD: { mode: absent }
      dependabot:
        default_level: internal
        repositories: [alpha]
        secrets:
          REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_API, visibility: private }
    defaults:
      dependabot:
        secrets:
          REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_API }
          GONE: { mode: absent }
      actions:
        secrets:
          DEPLOY_KEY: { from_env: OCTOFORM_SECRET_DEPLOY }
          API_TOKEN: { from_env: OCTOFORM_SECRET_API, updated_since: 2020-06-01 }
          OLD_TOKEN: { mode: absent }
          UNSET: { from_env: OCTOFORM_SECRET_UNSET }
      environments:
        - name: production
          secrets:
            DATABASE_URL: { from_env: OCTOFORM_SECRET_DEPLOY }
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          settings: { visibility: 'private' },
          secrets: ['API_TOKEN', 'OLD_TOKEN', 'UNDECLARED'].map((name) => ({
            name,
            updated_at: '2019-01-01T00:00:00Z',
            encrypted_value: '',
            key_id: 'old',
          })),
          dependabotSecrets: [
            {
              name: 'GONE',
              updated_at: '2019-01-01T00:00:00Z',
              encrypted_value: '',
              key_id: 'old',
            },
          ],
        }),
      },
      {
        secrets: ['NPM_TOKEN', 'OLD'].map((name) => ({
          name,
          updated_at: '2019-01-01T00:00:00Z',
          visibility: 'all',
          encrypted_value: '',
          key_id: 'old',
        })),
      },
    ),
  },
};

const codespacesSecrets: Scenario = {
  name: 'codespaces-secrets',
  env: { OCTOFORM_SECRET_REGISTRY: 'registry-value' },
  config: `version: 1
owners:
  acme:
    organization:
      codespaces:
        secrets:
          NPM_TOKEN:
            from_env: OCTOFORM_SECRET_REGISTRY
            updated_since: 2020-06-01
            visibility: selected
            repositories: [alpha]
          FRESH: { from_env: OCTOFORM_SECRET_REGISTRY, visibility: all }
          OLD: { mode: absent }
    defaults:
      codespaces:
        secrets:
          REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
          UNSET: { from_env: OCTOFORM_SECRET_UNSET }
          GONE: { mode: absent }
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          settings: { visibility: 'private' },
          codespacesSecrets: ['GONE', 'UNDECLARED'].map((name) => ({
            name,
            updated_at: '2019-01-01T00:00:00Z',
            encrypted_value: '',
            key_id: 'old',
          })),
        }),
      },
      {
        codespacesSecrets: ['NPM_TOKEN', 'OLD'].map((name) => ({
          name,
          updated_at: '2019-01-01T00:00:00Z',
          visibility: 'all',
          encrypted_value: '',
          key_id: 'old',
        })),
      },
    ),
  },
};

const copilotCodeReview: Scenario = {
  name: 'copilot-code-review',
  config: `version: 1
owners:
  acme:
    organization:
      copilot:
        code_review:
          default_effort: high
          runner:
            { type: labeled, labels: [gpu], group: review, allow_repository_customization: false }
    defaults:
      copilot:
        code_review:
          effort: max
          severity_filter: low
          custom_instructions: false
          mcp: true
          cross_repo_context: true
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          copilotCodeReview: {
            review_effort: { configured: null, effective: 'low' },
            available_review_efforts: ['low', 'high'],
            severity_filter: 'no_filter',
            custom_instructions_enabled: true,
            mcp_enabled: false,
            cross_repo_context_enabled: true,
          },
        }),
        beta: repository(),
      },
      {
        copilotEffort: {
          default_review_effort: {
            configured: 'low',
            effective: 'low',
            editable: false,
            managed_by: 'enterprise',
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
      },
    ),
  },
};

const pullRequestCap: Scenario = {
  name: 'pull-request-cap',
  config: `version: 1
owners:
  acme:
    organization:
      interactions:
        pull_request_cap: { enabled: false, max_open: 5, include_drafts: true }
    defaults:
      interactions:
        pull_request_cap:
          enabled: true
          max_open: 3
          include_drafts: false
          bypass: [Ada, eli]
`,
  owners: {
    acme: organization(
      11,
      {
        alpha: repository({
          pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: true },
          pullRequestCapBypass: ['ada', 'old'],
        }),
        beta: repository(),
      },
      {
        pullRequestCap: { enabled: false, max_open_pull_requests: 10, include_drafts: false },
      },
    ),
  },
};

const webhooks: Scenario = {
  name: 'webhooks',
  env: { OCTOFORM_SECRET_HOOK: 'hook-value' },
  config: `version: 1
owners:
  acme:
    organization:
      webhooks:
        - url: https://audit.example.com/github
          events: ['*']
          active: true
          content_type: json
          insecure_ssl: false
          secret: { from_env: OCTOFORM_SECRET_HOOK }
    defaults:
      webhooks:
        - url: https://ci.example.com/github
          rename_from: [https://old.example.com/github]
          events: [push, pull_request]
          active: true
          content_type: json
          insecure_ssl: true
          secret: { from_env: OCTOFORM_SECRET_HOOK, updated_since: 2020-06-01 }
        - url: http://plain.example.com/github
          events: [push]
        - url: https://gone.example.com/github
          mode: absent
        - url: https://unsigned.example.com/github
          secret: { mode: absent }
`,
  owners: {
    acme: organization(11, {
      alpha: repository({
        hooks: [
          { url: 'https://old.example.com/github', secret: 'old' },
          { url: 'https://gone.example.com/github' },
          { url: 'https://unsigned.example.com/github', secret: 'old' },
          { url: 'https://undeclared.example.com/private-path' },
        ].map((config, id) => ({
          id: id + 1,
          active: true,
          events: ['push'],
          updated_at: '2019-01-01T00:00:00Z',
          config: { content_type: 'form', insecure_ssl: '0', ...config },
        })),
      }),
    }),
  },
};

const autolinksAndDeployKeys: Scenario = {
  name: 'autolinks-and-deploy-keys',
  config: `version: 1
owners:
  acme:
    defaults:
      autolinks:
        - prefix: TICKET-
          url: https://tickets.example.com/browse/TICKET-<num>
          alphanumeric: false
        - prefix: BUG-
          url: https://bugs.example.com/<num>
        - prefix: OLD-
          mode: absent
    repos:
      alpha:
        deploy_keys:
          - title: Build server
            key: ${publicKeyLine('ssh-ed25519', 1)} build@example
          - title: Publisher
            key: ${publicKeyLine('ssh-rsa', 2)}
            read_only: false
          - key: ${publicKeyLine('ssh-ed25519', 3)}
            mode: absent
`,
  owners: {
    acme: organization(11, {
      alpha: repository({
        autolinks: [
          {
            id: 1,
            key_prefix: 'TICKET-',
            url_template: 'https://old.example.com/<num>',
            is_alphanumeric: true,
          },
          {
            id: 2,
            key_prefix: 'OLD-',
            url_template: 'https://old.example.com/<num>',
            is_alphanumeric: true,
          },
        ],
        deployKeys: [
          { id: 3, title: 'Old name', key: publicKeyLine('ssh-ed25519', 1), read_only: true },
          { id: 4, title: 'Leaving', key: publicKeyLine('ssh-ed25519', 3), read_only: true },
          { id: 5, title: 'Undeclared', key: publicKeyLine('ssh-ed25519', 4), read_only: false },
        ],
      }),
    }),
  },
};

const pages: Scenario = {
  name: 'pages',
  config: `version: 1
owners:
  acme:
    repos:
      alpha:
        pages:
          build: workflow
          domain: docs.example.com
          https_enforced: true
      beta:
        pages:
          build: branch
          source: { branch: gh-pages, path: /docs }
      gamma:
        pages: { mode: absent }
      delta:
        pages:
          build: branch
          source: { branch: main }
          domain: ''
          https_enforced: false
`,
  owners: {
    acme: organization(11, {
      alpha: repository({}),
      beta: repository({
        pages: { build_type: 'workflow', cname: null, https_enforced: true },
      }),
      gamma: repository({
        pages: {
          build_type: 'legacy',
          source: { branch: 'gh-pages', path: '/' },
          cname: null,
          https_enforced: true,
        },
      }),
      delta: repository({
        pages: {
          build_type: 'legacy',
          source: { branch: 'main', path: '/docs' },
          cname: 'old.example.com',
          https_enforced: true,
        },
      }),
    }),
  },
};

const codeSecurity: Scenario = {
  name: 'code-security',
  config: `version: 1
owners:
  acme:
    repos:
      alpha:
        security:
          code_security: true
          secret_scanning_non_provider_patterns: true
          secret_scanning_ai_detection: true
          secret_scanning_delegated_alert_dismissal: true
          secret_scanning_delegated_bypass: true
          secret_scanning_bypass_reviewers:
            - { team: security }
            - { role: security_manager, mode: exempt }
          code_scanning_default_setup: true
          code_scanning:
            languages: [actions, javascript-typescript]
            query_suite: extended
            threat_model: remote_and_local
            runner: { type: labeled, label: code-scanning }
          dependabot_runner: { type: labeled, label: dependabot, group: builders }
          ai_scan: { pull_requests: true, repository: true, scheduled: true }
      beta:
        security:
          advanced_security: false
          code_scanning:
            query_suite: default
            runner: { type: standard }
          dependabot_runner: { type: standard }
          ai_scan: { pull_requests: false }
`,
  owners: {
    acme: {
      ...organization(11, {
        alpha: repository({
          settings: {
            visibility: 'private',
            security_and_analysis: {
              code_security: { status: 'disabled' },
              secret_scanning_non_provider_patterns: { status: 'disabled' },
              secret_scanning_ai_detection: { status: 'disabled' },
              secret_scanning_delegated_alert_dismissal: { status: 'disabled' },
              secret_scanning_delegated_bypass: { status: 'disabled' },
            },
          },
        }),
        beta: repository({
          settings: { security_and_analysis: { advanced_security: { status: 'enabled' } } },
          codeScanning: true,
          codeScanningOptions: {
            languages: ['python'],
            query_suite: 'extended',
            threat_model: 'remote',
            runner_type: 'labeled',
            runner_label: 'code-scanning',
          },
        }),
      }),
      teams: { security: { id: 31, name: 'security', members: {} } },
      roles: [{ id: 41, name: 'security_manager', users: [], teams: [] }],
    },
  },
};

const organizationSecurity: Scenario = {
  name: 'organization-security',
  config: `version: 1
owners:
  acme:
    organization:
      security:
        ai_scan: { pull_requests: true, repository: true }
        configurations:
          - name: Baseline
            rename_from: [Old baseline]
            description: Applied to every repository
            settings:
              advanced_security: enabled
              dependency_graph: enabled
              dependency_graph_autosubmit_action: enabled
              dependency_graph_autosubmit_action_options: { labeled_runners: true }
              dependabot_alerts: enabled
              dependabot_reachability: not_set
              dependabot_security_updates: disabled
              dependabot_delegated_alert_dismissal: disabled
              code_security: enabled
              code_scanning_default_setup: enabled
              code_scanning_default_setup_options: { runner_type: labeled, runner_label: analysis }
              code_scanning_options: { allow_advanced: false }
              code_scanning_delegated_alert_dismissal: disabled
              secret_protection: enabled
              secret_scanning: enabled
              secret_scanning_push_protection: enabled
              secret_scanning_delegated_bypass: disabled
              secret_scanning_validity_checks: enabled
              secret_scanning_non_provider_patterns: enabled
              secret_scanning_generic_secrets: not_set
              secret_scanning_generic_secrets_push_protection: not_set
              secret_scanning_delegated_alert_dismissal: disabled
              secret_scanning_extended_metadata: enabled
              private_vulnerability_reporting: enabled
            enforcement: enforced
            default_for: public
            repositories: [alpha]
          - name: Created
            default_for: private_and_internal
            repositories: [beta]
          - name: Old
            mode: absent
        immutable_releases:
          enforced_repositories: selected
          repositories: [alpha]
        push_protection_patterns:
          github_token: enabled
`,
  owners: {
    acme: organization(
      11,
      { alpha: repository(), beta: repository() },
      {
        securityConfigurations: [
          {
            id: 1,
            name: 'Old baseline',
            target_type: 'organization',
            held: {
              description: 'Applied to every repository',
              enforcement: 'unenforced',
              advanced_security: 'enabled',
              dependency_graph: 'disabled',
              dependency_graph_autosubmit_action: 'enabled',
              dependency_graph_autosubmit_action_options: { labeled_runners: true },
              dependabot_alerts: 'enabled',
              dependabot_reachability: 'not_set',
              dependabot_security_updates: 'disabled',
              dependabot_delegated_alert_dismissal: 'disabled',
              code_scanning_default_setup: 'enabled',
              code_scanning_default_setup_options: {
                runner_type: 'labeled',
                runner_label: 'analysis',
              },
              code_scanning_options: { allow_advanced: false },
              code_scanning_delegated_alert_dismissal: 'disabled',
              secret_scanning: 'enabled',
              secret_scanning_push_protection: 'enabled',
              secret_scanning_delegated_bypass: 'disabled',
              secret_scanning_validity_checks: 'enabled',
              secret_scanning_non_provider_patterns: 'enabled',
              secret_scanning_generic_secrets: 'not_set',
              secret_scanning_generic_secrets_push_protection: 'not_set',
              secret_scanning_delegated_alert_dismissal: 'disabled',
              secret_scanning_extended_metadata: 'enabled',
              private_vulnerability_reporting: 'enabled',
            },
          },
          {
            id: 2,
            name: 'Old',
            target_type: 'organization',
            held: {},
            attached: { beta: 'attached' },
          },
        ],
        patterns: {
          pattern_config_version: 'v1',
          provider_pattern_overrides: [{ token_type: 'github_token', setting: 'not-set' }],
          custom_pattern_overrides: [],
        },
      },
    ),
  },
};

export const SCENARIOS: readonly Scenario[] = [
  repositorySettings,
  renamesAndBranches,
  archiving,
  properties,
  repositoryRulesets,
  organizationRulesets,
  actionsPolicies,
  branchProtection,
  access,
  labelsAndMilestones,
  environmentsAndFiles,
  repositoryActions,
  repositoryEnvironments,
  organizationActions,
  missingSeedFile,
  organizationSettings,
  teamsAndRoles,
  personalAccount,
  failures,
  unreadable,
  severalOwners,
  singleOwnerFile,
  secrets,
  webhooks,
  autolinksAndDeployKeys,
  pages,
  codeSecurity,
  organizationSecurity,
  codespacesSecrets,
  copilotCodeReview,
  pullRequestCap,
];
