/**
 * A policy may spell out a value GitHub already takes for granted, and GitHub
 * may answer without it. Neither is a difference.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readProtection, sameProtection } from '../src/resources/protection/branch-model.js';
import { readDefinition, sameDefinition } from '../src/resources/property-definitions/model.js';
import { readRuleset, rulesetBody, sameRuleset } from '../src/resources/rules/rulesets.js';
import type { BranchProtectionPolicy, RulesetPolicy } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

const owner = (over: Partial<FakeOwner> = {}): FakeOwner => ({
  id: 11,
  kind: 'org',
  settings: {},
  repos: { alpha: { settings: {}, properties: {}, rulesets: [] } },
  properties: {},
  rulesets: [],
  teams: {},
  roles: [],
  ...over,
});

const RULES_OFF = `
          block_creation: false
          block_update: false
          allow_fetch_and_merge: false
          block_deletion: false
          block_force_push: false
          require_linear_history: false
          require_signatures: false
          require_license_compliance_scanning: false
          require_pull_request: false
          required_approvals: 0
          dismiss_stale_reviews: false
          require_code_owner_review: false
          require_last_push_approval: false
          require_thread_resolution: false`;

const RULES_ON = `
          require_pull_request: true
          required_approvals: 0
          dismiss_stale_reviews: false
          require_code_owner_review: false
          require_last_push_approval: false
          require_thread_resolution: false
          required_checks: [build]
          strict_required_checks: false
          checks_not_enforced_on_create: false
          block_update: true
          allow_fetch_and_merge: false
          required_deployments: []
          restricted_file_paths: []
          restricted_file_extensions: []
          required_code_scanning: []
          copilot_code_review: { review_draft_pull_requests: false, review_on_push: false }
          commit_message_pattern: { operator: contains, pattern: a, negate: false, name: '' }
          commit_author_email_pattern: { operator: contains, pattern: a, negate: false }
          committer_email_pattern: { operator: contains, pattern: a, negate: false }
          branch_name_pattern: { operator: contains, pattern: a, negate: false }
          required_workflows: []
          workflows_not_enforced_on_create: false`;

const COMMON = `
          target_branches: [main]
          exclude: []
          enforcement: active`;

const BYPASS = `
          bypass:
            - { mode: always, users: [], teams: [], apps: [], roles: [5], deploy_keys: false, organization_admins: false }`;

const FAMILIES: Array<[string, string, () => FakeOwner]> = [
  [
    'repository rulesets',
    `    defaults:
      rulesets:
        - name: off${COMMON}
          bypass: []${RULES_OFF}
        - name: on${COMMON}${BYPASS}${RULES_ON}
`,
    () => owner(),
  ],
  [
    'organization rulesets',
    `    organization:
      rulesets:
        - name: off${COMMON}
          repositories: { include: ['~ALL'], exclude: [], protected: false }
          bypass: []${RULES_OFF}
        - name: on${COMMON}
          repositories:
            properties: [{ name: tier, values: [gold], source: custom }]
            exclude_properties: []${BYPASS}${RULES_ON}
`,
    () => owner(),
  ],
  [
    'classic branch protection',
    `    defaults:
      branch_protection:
        - branch: main
          required_checks: []
          strict_required_checks: false
          enforce_admins: false
          require_pull_request: false
          required_approvals: 0
          dismiss_stale_reviews: false
          require_code_owner_review: false
          require_last_push_approval: false
          require_linear_history: false
          allow_force_pushes: false
          allow_deletions: false
          block_creations: false
          require_conversation_resolution: false
          lock_branch: false
          allow_fork_syncing: false
          require_signatures: false
        - branch: develop
          require_pull_request: true
          required_approvals: 0
          dismiss_stale_reviews: false
          require_code_owner_review: false
          require_last_push_approval: false
          bypass_pull_request_allowances: { users: [], teams: [], apps: [] }
`,
    () =>
      owner({
        repos: {
          alpha: { settings: {}, properties: {}, rulesets: [], branches: ['develop'] },
        },
      }),
  ],
  [
    'environments',
    `    defaults:
      environments:
        - { name: production, reviewers: [] }
        - { name: staging }
`,
    () => owner(),
  ],
  [
    'teams',
    `    organization:
      teams:
        platform:
          name: platform
          description: ''
          privacy: closed
          notifications: true
          parent: ''
          mode: present
          rename_from: []
          membership: { maintainers: [], members: [], authoritative: false }
`,
    () => owner(),
  ],
  [
    'property definitions and values',
    `    organization:
      properties:
        fresh:
          value_type: string
          description: ''
          required: false
          default_value: ''
          values_editable_by: org_actors
          require_explicit_values: false
          mode: present
        held:
          value_type: multi_select
          allowed_values: [one]
          required: false
          values_editable_by: org_actors
          require_explicit_values: false
    defaults:
      properties: { fresh: '', held: [] }
`,
    () => owner({ properties: { held: { value_type: 'multi_select', allowed_values: ['one'] } } }),
  ],
  [
    'labels and milestones',
    `    defaults:
      labels:
        - { name: bug, color: 'ff0000', description: '', mode: present, rename_from: [] }
      milestones:
        - { title: First, description: '', state: open, mode: present, rename_from: [] }
`,
    () => owner(),
  ],
];

describe('a policy stating every optional value at its default', () => {
  for (const [family, body, start] of FAMILIES) {
    test(`is planned once for ${family}`, async () => {
      const github = fixture(`version: 1\nowners:\n  acme:\n${body}`, { acme: start() });

      const applied = await github.run(['apply', '--yes']);
      assert.equal(applied.status, 0, applied.stdout + applied.stderr);

      const again = await github.run(['plan', '--format', 'json']);
      const { owners } = JSON.parse(again.stdout) as {
        owners: Array<{ result: { changes: unknown[] } }>;
      };
      assert.deepEqual(owners[0]?.result.changes, []);
      assert.equal(again.status, 0, again.stderr);
    });
  }
});

const stored = (rules: Array<{ type: string; parameters?: Record<string, unknown> }>) =>
  readRuleset({
    id: 7,
    name: 'protect',
    conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
    rules,
  });

const policy: RulesetPolicy = { name: 'protect', target_branches: ['main'] };

describe('what GitHub answers when a value is at its default', () => {
  test('a copilot review parameter left out is off', () => {
    const current = stored([{ type: 'copilot_code_review', parameters: {} }]);

    for (const copilot_code_review of [
      {},
      { review_on_push: false },
      { review_draft_pull_requests: false, review_on_push: false },
    ]) {
      assert.ok(sameRuleset(current, { ...policy, copilot_code_review }));
    }
    assert.ok(!sameRuleset(current, { ...policy, copilot_code_review: { review_on_push: true } }));
  });

  test('switching off a rule that is there is still a change', () => {
    const declared: RulesetPolicy = { ...policy, block_update: true };
    const current = readRuleset({
      ...(rulesetBody(declared) as Parameters<typeof readRuleset>[0]),
      id: 7,
    });

    assert.ok(!sameRuleset(current, { ...policy, block_update: false }));
  });

  test('asking for no approvals still asks for a pull request', () => {
    assert.ok(!sameRuleset(stored([]), { ...policy, required_approvals: 0 }));
  });

  test('nobody allowed past a required review is the same as no allowance', () => {
    const nobody = { users: [], teams: [], apps: [] };
    const declared: BranchProtectionPolicy = {
      branch: 'main',
      bypass_pull_request_allowances: nobody,
    };

    assert.ok(sameProtection(readProtection({ required_pull_request_reviews: {} }), declared));
    assert.ok(!sameProtection(readProtection({}), declared));
    assert.ok(
      !sameProtection(
        readProtection({
          required_pull_request_reviews: {
            bypass_pull_request_allowances: { users: [{ login: 'dana' }] },
          },
        }),
        declared,
      ),
    );
  });

  test('a property nobody said who may edit is edited by organisation actors', () => {
    const current = readDefinition({ property_name: 'tier', value_type: 'string' });
    assert.ok(current);

    assert.ok(sameDefinition(current, { value_type: 'string', values_editable_by: 'org_actors' }));
    assert.ok(
      !sameDefinition(current, {
        value_type: 'string',
        values_editable_by: 'org_and_repo_actors',
      }),
    );
  });
});
