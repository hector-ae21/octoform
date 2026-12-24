/**
 * What a plan line says about a ruleset or a protected branch: the stored
 * state on one side, and on the other what the write will leave behind.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PROTECTION_KEYS,
  describeProtection,
  readProtection,
} from '../src/resources/protection/branch-model.js';
import { planRepo } from '../src/core/plan.js';
import { RULE_KEYS, describeRuleset, readRuleset } from '../src/resources/rules/rulesets.js';
import { capability } from '../src/github/capabilities.js';
import type {
  BranchProtectionSettings,
  Change,
  PolicySet,
  RepoDetail,
  RuleSettings,
} from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';

const STORED = {
  id: 7,
  name: 'protect',
  target: 'branch',
  enforcement: 'disabled',
  conditions: { ref_name: { include: ['refs/heads/live/*'], exclude: ['refs/heads/live/skip'] } },
  rules: [
    {
      type: 'pull_request',
      parameters: {
        required_approving_review_count: 0,
        required_reviewers: [],
        require_extra_approval_for_unattributed_changes: false,
        dismissal_restriction: { enabled: false },
      },
    },
    {
      type: 'required_status_checks',
      parameters: { required_status_checks: [{ context: 'verify' }] },
    },
    { type: 'non_fast_forward' },
  ],
};

const planned = (structure: RepoDetail['structure'], policy: PolicySet): Change[] =>
  planRepo(
    'account',
    {
      name: 'thing',
      visibility: 'public',
      private: false,
      archived: false,
      default_branch: 'main',
      description: null,
      homepage: null,
      topics: [],
      settings: {},
      structure,
    } as unknown as RepoDetail,
    policy,
    {
      rulesetCapability: capability('supported', 'available in this fixture', 'resource-state'),
      ownerKind: 'org',
    },
  );

test('an update of a ruleset reads as what will be stored', () => {
  const [change] = planned(
    { rulesets: [readRuleset(STORED)] },
    { rulesets: [{ name: 'protect', target_branches: ['live/*'], required_approvals: 1 }] },
  );
  const kept = 'branch: live/*; except live/skip; disabled';
  assert.equal(
    change?.from,
    `${kept}; 0 approval(s); checks: verify; no force-push; 3 unmanaged parameter(s)`,
  );
  assert.equal(
    change?.to,
    `${kept}; 1 approval(s); checks: verify; no force-push; 3 unmanaged parameter(s)`,
  );
});

test('a change of strict checks does not read as no change', () => {
  const current = readProtection({
    required_status_checks: { strict: false, contexts: ['verify'] },
    enforce_admins: { enabled: true },
  });
  const [change] = planned(
    { branchProtection: { main: current } },
    { branch_protection: [{ branch: 'main', strict_required_checks: true }] },
  );
  assert.equal(change?.from, 'checks: verify; admins included');
  assert.equal(change?.to, 'checks: verify; up-to-date branches; admins included');
});

const RULES: Required<RuleSettings> = {
  require_pull_request: true,
  required_approvals: 1,
  dismiss_stale_reviews: true,
  require_code_owner_review: true,
  require_last_push_approval: true,
  require_thread_resolution: true,
  allowed_merge_methods: ['squash'],
  required_checks: ['ci'],
  strict_required_checks: true,
  checks_not_enforced_on_create: true,
  required_deployments: ['prod'],
  block_creation: true,
  block_update: true,
  allow_fetch_and_merge: true,
  block_deletion: true,
  block_force_push: true,
  require_linear_history: true,
  require_signatures: true,
  merge_queue: { merge_method: 'SQUASH' },
  required_code_scanning: [
    { tool: 'CodeQL', alerts_threshold: 'errors', security_alerts_threshold: 'all' },
  ],
  require_license_compliance_scanning: true,
  copilot_code_review: { review_on_push: true },
  commit_message_pattern: { operator: 'starts_with', pattern: 'a' },
  commit_author_email_pattern: { operator: 'starts_with', pattern: 'a' },
  committer_email_pattern: { operator: 'starts_with', pattern: 'a' },
  branch_name_pattern: { operator: 'starts_with', pattern: 'a' },
  tag_name_pattern: { operator: 'starts_with', pattern: 'a' },
  restricted_file_paths: ['a'],
  restricted_file_extensions: ['.a'],
  max_file_size: 1,
  max_file_path_length: 1,
  required_workflows: [{ path: 'ci.yml' }],
  workflows_not_enforced_on_create: true,
};

test('every ruleset key shows in the line', () => {
  const bare = { name: 'x', target_branches: ['main'] };
  for (const key of RULE_KEYS) {
    assert.notEqual(describeRuleset({ ...bare, [key]: RULES[key] }), describeRuleset(bare), key);
  }
});

test('every protection key shows in the line', () => {
  const nobody = { users: ['a'], teams: [], apps: [] };
  const restrictions = [
    'dismissal_restrictions',
    'bypass_pull_request_allowances',
    'restrict_pushes',
  ];
  for (const key of PROTECTION_KEYS) {
    const value = restrictions.includes(key)
      ? nobody
      : key === 'required_checks'
        ? ['ci']
        : key === 'required_approvals'
          ? 1
          : true;
    const settings = { [key]: value } as BranchProtectionSettings;
    assert.notEqual(describeProtection(settings), describeProtection({}), key);
  }
});

test('an organisation ruleset update reads as what will be stored', async () => {
  const target = fixture(
    `version: 1
owners:
  acme:
    organization:
      rulesets:
        - name: protect
          target_branches: ['live/*']
          repositories: { include: ['*'] }
          required_approvals: 1
`,
    {
      acme: {
        id: 1,
        kind: 'org',
        settings: {},
        repos: {},
        properties: {},
        rulesets: [
          {
            ...STORED,
            conditions: { ...STORED.conditions, repository_name: { include: ['*'] } },
          },
        ],
        teams: {},
        roles: [],
      },
    },
  );
  const run = await target.run(['plan', '--format', 'json']);
  const { owners } = JSON.parse(run.stdout) as { owners: Array<{ result: { changes: Change[] } }> };
  assert.equal(
    owners[0]?.result.changes[0]?.to,
    'branch: live/*; except live/skip; disabled; 1 approval(s); checks: verify; no force-push; 3 unmanaged parameter(s); repositories *',
  );
});
