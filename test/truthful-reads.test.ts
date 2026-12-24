/** The CLI against reads that are long, differently cased, refused or broken. */

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { FakeOwner, FakeRepository } from './support/fake-github.js';

function repository(extra: Partial<FakeRepository> = {}): FakeRepository {
  return { settings: {}, properties: {}, rulesets: [], ...extra };
}

function organization(repos: Record<string, FakeRepository>): FakeOwner {
  return {
    id: 11,
    kind: 'org',
    settings: {},
    repos,
    properties: {},
    rulesets: [],
    teams: {},
    roles: [],
  };
}

function config(body: string): string {
  return `version: 1\nowners:\n  acme:\n${body}`;
}

const classifying = config(`    classify:
      property: kind
      rules:
        - { type: package, when: { file_exists: package.json } }
        - { type: other, when: { visibility: public } }
    types:
      package: { features: { wiki: false } }
      other: { features: { wiki: true } }
`);

const PROPERTY_VALUES = 'GET /orgs/acme/properties/values';

describe('truthful reads', { concurrency: true }, () => {
  test('a ruleset and an environment on the second page plan no change', async () => {
    const rulesets = Array.from({ length: 101 }, (_unused, index) => ({
      id: index + 1,
      name: `rule-${index}`,
      target: 'branch',
      enforcement: 'active',
      conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
      rules: [{ type: 'deletion' }],
    }));
    const environments = Array.from({ length: 101 }, (_unused, index) => ({
      name: `env-${index}`,
      protection_rules: [],
      deployment_branch_policy: null,
    }));
    const target = fixture(
      config(`    defaults:
      environments: [{ name: env-100 }]
      rulesets:
        - { name: rule-100, target_branches: [main], block_deletion: true }
`),
      { acme: organization({ alpha: repository({ rulesets, environments }) }) },
    );

    const run = await target.run(['plan']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
  });

  test('a login spelled in another case is the same member', async () => {
    const owner = organization({});
    owner.teams = { core: { id: 1, name: 'core', members: { ana: 'member', admin: 'member' } } };
    const target = fixture(
      config(`    organization:
      teams:
        Core: { name: core, membership: { authoritative: true, members: [Ana, Admin] } }
`),
      { acme: owner },
    );

    const run = await target.run(['plan']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
  });

  test('an owner and a repository asked for in another case are found', async () => {
    const target = fixture(config('    defaults: { features: { wiki: false } }\n'), {
      acme: organization({ Alpha: repository({ settings: { has_wiki: true } }) }),
    });

    const run = await target.run(['plan', '--owner', 'ACME', '--repo', 'acme/alpha']);

    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /Alpha/);
  });

  test('classify leaves a repository alone when a file a rule needs cannot be read', async () => {
    const target = fixture(classifying, {
      acme: organization({ alpha: repository(), beta: repository() }),
    });
    target.edit((state) => {
      state.failures['GET /repos/acme/alpha/contents/package.json'] = 500;
    });

    const run = await target.run(['classify', '--apply', '--yes']);

    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.deepEqual(
      run.writes.map((write) => (write.body as { repository_names: string[] }).repository_names),
      [['beta']],
    );
    assert.match(run.stdout, /could not be read[^\n]*alpha/i);
    assert.doesNotMatch(run.stdout, /matched no rule/);
  });

  test('classify writes nothing when the property values cannot be read', async () => {
    const target = fixture(classifying, { acme: organization({ alpha: repository() }) });
    target.edit((state) => {
      state.failures[PROPERTY_VALUES] = 403;
    });

    const run = await target.run(['classify', '--apply', '--yes']);

    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.deepEqual(run.writes, []);
    assert.doesNotMatch(run.stdout, /proposal/);
    assert.match(run.stdout + run.stderr, /could not read/i);
  });

  test('plan reports a repository whose type cannot be resolved and plans nothing for it', async () => {
    const target = fixture(
      `${classifying}    defaults: { features: { issues: false } }
    repos:
      beta: { type: package }
`,
      { acme: organization({ alpha: repository(), beta: repository() }) },
    );
    target.edit((state) => {
      state.failures[PROPERTY_VALUES] = 403;
    });

    const run = await target.run(['plan']);

    assert.equal(run.status, 4, run.stdout + run.stderr);
    assert.match(run.stdout, /alpha: could not read/);
    assert.doesNotMatch(run.stdout, /^ {2}alpha$/m);
    assert.match(run.stdout, /^ {2}beta$/m);
  });

  test('plan ignores unreadable property values when no types are declared', async () => {
    const target = fixture(
      config('    classify: { property: kind }\n    defaults: { features: { wiki: false } }\n'),
      { acme: organization({ alpha: repository({ settings: { has_wiki: true } }) }) },
    );
    target.edit((state) => {
      state.failures[PROPERTY_VALUES] = 403;
    });

    const run = await target.run(['plan']);

    assert.equal(run.status, 1, run.stdout + run.stderr);
  });

  test('audit says the types could not be read instead of calling them missing', async () => {
    const target = fixture(classifying, { acme: organization({ alpha: repository() }) });
    target.edit((state) => {
      state.failures[PROPERTY_VALUES] = 403;
    });

    const run = await target.run(['audit']);

    assert.match(run.stdout, /could not read/i);
    assert.doesNotMatch(run.stdout, /no type recorded/);
    assert.equal(run.status, 4, run.stdout + run.stderr);
  });

  test('audit runs with a token that has no user behind it, on what is public', async () => {
    const solo: FakeOwner = {
      ...organization({
        open: repository(),
        closed: repository({ settings: { private: true, visibility: 'private' } }),
      }),
      kind: 'user',
    };
    const target = fixture(
      'owner: solo\naudit: { require_type: false, require_description: { visibility: public } }\n',
      { solo },
    );
    target.edit((state) => {
      state.installationToken = true;
    });

    const run = await target.run(['audit']);

    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stdout, /open\s+no description/);
    assert.doesNotMatch(run.stdout, /closed/);
    assert.equal(run.stderr.match(/only public repositories/g)?.length, 1, run.stderr);
  });

  test('a command that writes still refuses a token that has no user behind it', async () => {
    const target = fixture(config('    defaults: { features: { wiki: false } }\n'), {
      acme: organization({ alpha: repository({ settings: { has_wiki: true } }) }),
    });
    target.edit((state) => {
      state.installationToken = true;
    });

    const run = await target.run(['apply', '--yes']);

    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.deepEqual(run.writes, []);
  });

  test('updating reviewers keeps the rest of the environment', async () => {
    const environment = {
      name: 'production',
      protection_rules: [
        { type: 'wait_timer', wait_timer: 30 },
        { type: 'required_reviewers', prevent_self_review: true, reviewers: [] },
      ],
      deployment_branch_policy: { protected_branches: true, custom_branch_policies: false },
    };
    const target = fixture(
      config('    defaults:\n      environments: [{ name: production, reviewers: [dev] }]\n'),
      { acme: organization({ alpha: repository({ environments: [environment] }) }) },
    );

    const run = await target.run(['apply', '--yes']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.deepEqual(run.writes[0]?.body, {
      reviewers: [{ type: 'User', id: 500 }],
      wait_timer: 30,
      prevent_self_review: true,
      deployment_branch_policy: { protected_branches: true, custom_branch_policies: false },
    });
  });

  test('everything after a rename goes to the new name', async () => {
    const target = fixture(
      config(`    repos:
      old:
        repo: { name: new, rename_from: [old], topics: [tooling] }
        rulesets: [{ name: keep, target_branches: [main], block_deletion: true }]
        files: [{ path: docs/SEED.md, from: seed.md, mode: create-if-missing }]
`),
      { acme: organization({ old: repository() }) },
    );
    writeFileSync(join(target.dir, 'seed.md'), 'seed\n', 'utf8');

    const run = await target.run(['apply', '--yes']);

    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.deepEqual(
      run.writes.map((write) => `${write.method} ${write.path}`),
      [
        'PATCH /repos/acme/old',
        'PUT /repos/acme/new/topics',
        'POST /repos/acme/new/rulesets',
        'PUT /repos/acme/new/contents/docs/SEED.md',
      ],
    );
  });
});
