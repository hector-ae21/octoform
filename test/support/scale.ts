/**
 * Simulated estates of any size: one configuration with a representative
 * policy, and the organizations it governs. Every name in them is invented.
 */

import type { FakeOwner, FakeRepository } from './fake-github.js';
import type { Scale } from './types.js';

const TYPES = ['service', 'library', 'docs'] as const;

const login = (account: number): string => `org-${String(account + 1).padStart(2, '0')}`;

const POLICY = `classify: { property: kind }
organization:
  profile: { description: Governed }
  members: { base_permission: read, create_public_repositories: false }
  properties:
    kind: { value_type: single_select, allowed_values: [service, library, docs] }
    tier: { value_type: single_select, allowed_values: [bronze, gold] }
  actions:
    sha_pinning_required: true
    workflow_permissions: { default: read }
  teams:
    maintainers: { privacy: closed }
defaults:
  features: { issues: true, projects: false }
  merge: { allow_merge_commit: false, delete_branch_on_merge: true }
  repo: { web_commit_signoff_required: true }
  security: { vulnerability_alerts: true, secret_scanning: true }
  labels:
    - { name: bug, color: d73a4a, description: Something is broken }
    - { name: feature, color: 0e8a16 }
    - { name: chore, color: cccccc }
  rulesets:
    - name: main
      target_branches: [main]
      block_deletion: true
      block_force_push: true
      require_pull_request: true
      required_approvals: 1
  properties: { tier: gold }
  access:
    teams: { maintainers: maintain }
    users: { dana: write }
  actions:
    enabled: true
    allowed_actions: all
    workflow_permissions: { default: read, can_approve_pull_requests: false }
    retention_days: 30
types:
  service:
    merge: { allow_auto_merge: true }
  library:
    features: { wiki: false }
  docs:
    features: { wiki: true }
`;

/** The configuration of an estate, the same policy for every organization. */
export function scaledConfig({ accounts }: Scale): string {
  const owners = Array.from({ length: accounts }, (_, account) => `  ${login(account)}: {}`);
  return `version: 1\nowners:\n${owners.join('\n')}\n${POLICY}`;
}

/** A repository that differs from the policy in a few places. */
function repository(index: number): FakeRepository {
  return {
    settings: {
      has_issues: true,
      has_wiki: true,
      has_projects: true,
      allow_merge_commit: true,
      delete_branch_on_merge: false,
      allow_auto_merge: false,
      web_commit_signoff_required: false,
      security_and_analysis: { secret_scanning: { status: 'disabled' } },
    },
    properties: { kind: TYPES[index % TYPES.length], tier: 'bronze' },
    rulesets: [
      {
        id: 1,
        name: 'main',
        target: 'branch',
        enforcement: 'active',
        conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
        rules: [{ type: 'deletion' }],
      },
    ],
    labels: [{ name: 'bug', color: 'd73a4a', description: null }],
    collaborators: { dana: 'read' },
    teams: { maintainers: 'push' },
  };
}

function organization(account: number, repositories: number): FakeOwner {
  return {
    id: 1000 + account,
    kind: 'org',
    settings: {
      description: 'Old',
      default_repository_permission: 'write',
      members_can_create_public_repositories: true,
    },
    repos: Object.fromEntries(
      Array.from({ length: repositories }, (_, index) => [
        `repo-${String(index).padStart(4, '0')}`,
        repository(index),
      ]),
    ),
    properties: {},
    rulesets: [],
    teams: { maintainers: { id: 1, name: 'maintainers', privacy: 'closed', members: {} } },
    roles: [],
    members: ['dana'],
  };
}

/**
 * The organizations of an estate. The first ones take one repository more when
 * the total does not divide evenly.
 */
export function scaledOwners({ accounts, repositories }: Scale): Record<string, FakeOwner> {
  return Object.fromEntries(
    Array.from({ length: accounts }, (_, account) => [
      login(account),
      organization(
        account,
        Math.floor(repositories / accounts) + (account < repositories % accounts ? 1 : 0),
      ),
    ]),
  );
}
