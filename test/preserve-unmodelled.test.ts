/**
 * A write replaces the whole object, so what GitHub holds and no policy can
 * say has to go back with it.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  protectionBody,
  readProtection,
  sameProtection,
} from '../src/resources/protection/branch-model.js';
import {
  definitionBody,
  readDefinition,
  sameDefinition,
} from '../src/resources/property-definitions/model.js';
import {
  describeExistingRuleset,
  readRuleset,
  rulesetBody,
  sameRuleset,
} from '../src/resources/rules/rulesets.js';
import type { RulesetPolicy } from '../src/types/index.js';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner } from './support/fake-github.js';

type Parameters = Record<string, unknown>;

const stored = (type: string, parameters: Parameters, target = 'branch') => ({
  id: 7,
  name: 'protect',
  target,
  enforcement: 'active',
  conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
  rules: [{ type, parameters }],
});

const policy: RulesetPolicy = { name: 'protect', target_branches: ['main'], block_deletion: true };

/** The parameters sent for one rule when a stored ruleset is written back. */
function sent(
  type: string,
  parameters: Parameters,
  declared: Partial<RulesetPolicy> = {},
): Parameters | undefined {
  const current = readRuleset(stored(type, parameters));
  const body = rulesetBody({ ...policy, ...declared }, current);
  const rules = body.rules as Array<{ type: string; parameters?: Parameters }>;
  return rules.find((rule) => rule.type === type)?.parameters;
}

const pattern = { operator: 'starts_with', pattern: 'feat', negate: false };

const UNMODELLED: Array<[string, Parameters, Parameters]> = [
  [
    'pull_request',
    {
      required_approving_review_count: 1,
      dismiss_stale_reviews_on_push: false,
      require_code_owner_review: false,
      require_last_push_approval: false,
      required_review_thread_resolution: false,
    },
    {
      require_extra_approval_for_unattributed_changes: true,
      required_reviewers: [{ minimum_approvals: 1, reviewer: { id: 3, type: 'Team' } }],
      dismissal_restriction: { enabled: true, allowed_actors: [] },
    },
  ],
  [
    'file_path_restriction',
    { restricted_file_paths: ['secrets/**'] },
    { ignored_file_paths: ['secrets/readme'] },
  ],
  ['max_file_size', { max_file_size: 10 }, { ignored_file_paths: ['assets/**'] }],
  ['max_file_path_length', { max_file_path_length: 200 }, { later_addition: 1 }],
  [
    'required_status_checks',
    {
      required_status_checks: [{ context: 'ci' }],
      strict_required_status_checks_policy: false,
      do_not_enforce_on_create: false,
    },
    { later_addition: 'kept' },
  ],
  ['update', { update_allows_fetch_and_merge: false }, { later_addition: 'kept' }],
  ['merge_queue', { merge_method: 'SQUASH', max_entries_to_build: 3 }, { later_addition: 'kept' }],
  ['copilot_code_review', { review_on_push: true }, { later_addition: 'kept' }],
  ['code_scanning', { code_scanning_tools: [] }, { later_addition: 'kept' }],
  ['workflows', { workflows: [], do_not_enforce_on_create: false }, { later_addition: 'kept' }],
  ['branch_name_pattern', pattern, { later_addition: 'kept' }],
];

describe('ruleset parameters octoform does not model', () => {
  for (const [type, modelled, extra] of UNMODELLED) {
    test(`${type} keeps them through a write, on a repository and an organisation`, () => {
      const parameters = { ...modelled, ...extra };
      assert.deepEqual(sent(type, parameters), parameters);
      const organisation = readRuleset({
        ...stored(type, parameters),
        conditions: {
          ref_name: { include: ['refs/heads/main'] },
          repository_name: { include: ['*'] },
        },
      });
      const body = rulesetBody(policy, organisation);
      const rules = body.rules as Array<{ type: string; parameters?: Parameters }>;
      assert.deepEqual(rules.find((rule) => rule.type === type)?.parameters, parameters);
    });
  }

  test('a declared value still replaces the modelled key, and an optional one still clears', () => {
    assert.deepEqual(
      sent(
        'branch_name_pattern',
        { ...pattern, name: 'old', later_addition: 1 },
        { branch_name_pattern: { operator: 'ends_with', pattern: 'x' } },
      ),
      { operator: 'ends_with', pattern: 'x', negate: false, later_addition: 1 },
    );
    assert.deepEqual(
      sent(
        'merge_queue',
        { merge_method: 'SQUASH', max_entries_to_build: 3, later_addition: 1 },
        { merge_queue: { merge_method: 'MERGE' } },
      ),
      { merge_method: 'MERGE', max_entries_to_build: 3, later_addition: 1 },
    );
  });

  test('a rule switched off is removed whole', () => {
    assert.equal(
      sent(
        'update',
        { update_allows_fetch_and_merge: false, later_addition: 1 },
        { block_update: false },
      ),
      undefined,
    );
  });

  test('they are not differences, and the description says they are kept', () => {
    const current = readRuleset(
      stored('max_file_size', { max_file_size: 10, ignored_file_paths: ['a'] }),
    );
    assert.ok(sameRuleset(current, { ...policy, block_deletion: false, max_file_size: 10 }));
    assert.match(describeExistingRuleset(current), /1 unmanaged parameter\(s\)/);
  });
});

describe('the application a required status check is bound to', () => {
  const checks = {
    required_status_checks: [
      { context: 'ci', integration_id: 15 },
      { context: 'ci', integration_id: 16 },
      { context: 'lint' },
      { context: 'old', integration_id: 15 },
    ],
  };

  test('is sent back for every context still required', () => {
    assert.deepEqual(sent('required_status_checks', checks)?.required_status_checks, [
      { context: 'ci', integration_id: 15 },
      { context: 'ci', integration_id: 16 },
      { context: 'lint' },
      { context: 'old', integration_id: 15 },
    ]);
    assert.deepEqual(
      sent('required_status_checks', checks, { required_checks: ['ci', 'new'] })
        ?.required_status_checks,
      [
        { context: 'ci', integration_id: 15 },
        { context: 'ci', integration_id: 16 },
        { context: 'new' },
      ],
    );
  });

  test('is not a difference, on a ruleset or on branch protection', () => {
    const ruleset = readRuleset(stored('required_status_checks', checks));
    assert.ok(
      sameRuleset(ruleset, {
        name: 'protect',
        target_branches: ['main'],
        required_checks: ['ci', 'lint', 'old'],
      }),
    );
    const protection = readProtection({
      required_status_checks: { contexts: ['ci'], checks: [{ context: 'ci', app_id: 15 }] },
    });
    assert.ok(sameProtection(protection, { branch: 'main', required_checks: ['ci'] }));
  });

  test('travels with classic protection as checks', () => {
    const protection = readProtection({
      required_status_checks: {
        strict: true,
        contexts: ['ci', 'lint', 'old'],
        checks: [
          { context: 'ci', app_id: 15 },
          { context: 'lint', app_id: null },
          { context: 'old', app_id: 15 },
        ],
      },
    });
    const body = protectionBody(
      { branch: 'main', required_checks: ['ci', 'lint', 'new'] },
      protection,
    );
    assert.deepEqual(body.required_status_checks, {
      strict: true,
      checks: [
        { context: 'ci', app_id: 15 },
        { context: 'lint', app_id: -1 },
        { context: 'new', app_id: -1 },
      ],
    });
  });

  test('leaves classic protection sending contexts when no required one is bound', () => {
    const unbound = readProtection({
      required_status_checks: { contexts: ['ci'], checks: [{ context: 'ci', app_id: null }] },
    });
    assert.deepEqual(protectionBody({ branch: 'main' }, unbound).required_status_checks, {
      strict: false,
      contexts: ['ci'],
    });
    const removed = readProtection({
      required_status_checks: { contexts: ['old'], checks: [{ context: 'old', app_id: 15 }] },
    });
    assert.deepEqual(
      protectionBody({ branch: 'main', required_checks: ['ci'] }, removed).required_status_checks,
      { strict: false, contexts: ['ci'] },
    );
  });
});

describe('the pattern of a text property', () => {
  const current = readDefinition({
    property_name: 'code',
    value_type: 'string',
    description: 'Code',
    regex: '^[a-z]+$',
  });
  assert.ok(current);

  test('is kept while the property stays text, and dropped with the type', () => {
    assert.equal(definitionBody({ value_type: 'string' }, current).regex, '^[a-z]+$');
    assert.equal('regex' in definitionBody({ value_type: 'single_select' }, current), false);
  });

  test('is no difference on an untouched definition', () => {
    assert.ok(sameDefinition(current, { value_type: 'string', description: 'Code' }));
  });
});

describe('the keys a ruleset update does not declare', () => {
  const held = (enforcement: string, target = 'branch') =>
    readRuleset({
      ...stored('max_file_size', { max_file_size: 10 }, target),
      enforcement,
      conditions: { ref_name: { include: ['refs/heads/main'], exclude: ['refs/heads/release'] } },
    });
  const changed: RulesetPolicy = { name: 'protect', target_branches: ['main'], max_file_size: 20 };
  const refs = (body: Record<string, unknown>): unknown =>
    (body.conditions as { ref_name: { exclude: string[] } }).ref_name.exclude;

  for (const enforcement of ['disabled', 'evaluate']) {
    test(`a ${enforcement} ruleset stays so, on a repository and an organisation`, () => {
      assert.equal(rulesetBody(changed, held(enforcement)).enforcement, enforcement);
      const organisation = readRuleset({
        ...stored('max_file_size', { max_file_size: 10 }),
        enforcement,
        conditions: { repository_name: { include: ['*'] } },
      });
      assert.equal(rulesetBody(changed, organisation).enforcement, enforcement);
    });
  }

  test('exclusions are kept, and cleared by an empty list', () => {
    assert.deepEqual(refs(rulesetBody(changed, held('active'))), ['refs/heads/release']);
    assert.deepEqual(refs(rulesetBody({ ...changed, exclude: [] }, held('active'))), []);
  });

  test('exclusions are not carried to another target', () => {
    const tags: RulesetPolicy = { name: 'protect', target_tags: ['v*'] };
    assert.deepEqual(refs(rulesetBody(tags, held('active'))), []);
  });

  test('a new ruleset is active and excludes nothing', () => {
    const body = rulesetBody(changed);
    assert.equal(body.enforcement, 'active');
    assert.deepEqual(refs(body), []);
  });
});

const CONFIG = `version: 1
owners:
  acme:
    defaults:
      rulesets:
        - name: protect
          target_branches: [main]
          block_deletion: true
          max_file_size: 20
          required_checks: [ci]
`;

function acme(): FakeOwner {
  return {
    id: 1,
    kind: 'org',
    settings: {},
    repos: {
      alpha: {
        settings: {},
        properties: {},
        rulesets: [
          {
            id: 7,
            name: 'protect',
            target: 'branch',
            enforcement: 'active',
            conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
            rules: [
              {
                type: 'max_file_size',
                parameters: { max_file_size: 10, ignored_file_paths: ['assets/**'] },
              },
              {
                type: 'required_status_checks',
                parameters: { required_status_checks: [{ context: 'ci', integration_id: 15 }] },
              },
            ],
          },
        ],
      },
    },
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

describe('through the CLI', () => {
  test('a saved plan is refused when a kept value changed after it', async () => {
    const target = fixture(CONFIG, { acme: acme() });
    const saved = await target.run(['plan', '--out', 'plan.json']);
    assert.equal(saved.status, 1, saved.stderr);
    target.edit((state) => {
      const ruleset = state.owners.acme?.repos.alpha?.rulesets[0] as {
        rules: Array<{ parameters: Parameters }>;
      };
      (ruleset.rules[0] as { parameters: Parameters }).parameters.ignored_file_paths = ['other'];
    });

    const refused = await target.run(['apply', '--plan', 'plan.json', '--yes']);
    assert.equal(refused.status, 2, refused.stdout + refused.stderr);
    assert.deepEqual(refused.writes, []);
  });

  for (const [name, commands] of [
    ['apply', [['apply', '--yes']]],
    [
      'a saved plan',
      [
        ['plan', '--out', 'plan.json'],
        ['apply', '--plan', 'plan.json', '--yes'],
      ],
    ],
  ] as const) {
    test(`${name} sends back what it does not model`, async () => {
      const target = fixture(CONFIG, { acme: acme() });
      let written: unknown;
      for (const command of commands) {
        const run = await target.run([...command]);
        assert.notEqual(run.status, 2, run.stdout + run.stderr);
        written = run.writes.find((request) => request.method === 'PUT')?.body;
      }
      const { rules } = written as { rules: Array<{ type: string; parameters?: Parameters }> };
      const parameters = (type: string): Parameters | undefined =>
        rules.find((rule) => rule.type === type)?.parameters;
      assert.deepEqual(parameters('max_file_size'), {
        max_file_size: 20,
        ignored_file_paths: ['assets/**'],
      });
      assert.deepEqual(parameters('required_status_checks')?.required_status_checks, [
        { context: 'ci', integration_id: 15 },
      ]);
    });
  }
});
