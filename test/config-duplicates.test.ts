/** A list that names one thing twice is refused while the configuration loads. */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ConfigError, loadConfig } from '../src/config/resolve.js';
import type { ResolvedConfig } from '../src/types/index.js';

function load(yaml: string, files: Record<string, string> = {}): ResolvedConfig {
  const dir = mkdtempSync(join(tmpdir(), 'octoform-duplicates-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  writeFileSync(join(dir, 'octoform.yml'), yaml);
  return loadConfig(join(dir, 'octoform.yml'));
}

function refused(yaml: string, message: RegExp): void {
  assert.throws(
    () => load(yaml, { 'seed.txt': 'x' }),
    (error: Error) => {
      assert.ok(error instanceof ConfigError, error.stack);
      assert.match(error.message, message);
      return true;
    },
  );
}

const file = (body: string): string => `owner: acme\n${body}\n`;

for (const [title, body, message] of [
  [
    'a label in two spellings',
    'defaults: { labels: [{ name: bug }, { name: Bug }] }',
    /"defaults\.labels" declares both "bug" and "Bug", which are one name to GitHub/,
  ],
  [
    'a label declared present and absent',
    'defaults: { labels: [{ name: bug }, { name: bug, mode: absent }] }',
    /"defaults\.labels" declares "bug" twice/,
  ],
  [
    'a milestone title',
    'types: { lib: { milestones: [{ title: v1 }, { title: v1 }] } }',
    /"types\.lib\.milestones" declares "v1" twice/,
  ],
  [
    'an environment in two spellings',
    'repos: { site: { environments: [{ name: prod }, { name: Prod }] } }',
    /"repos\.site\.environments" declares both "prod" and "Prod"/,
  ],
  [
    'a reviewer',
    'defaults: { environments: [{ name: prod, reviewers: [ana, Ana] }] }',
    /"defaults\.environments\[0\]\.reviewers" declares both "ana" and "Ana"/,
  ],
  [
    'a ruleset name',
    'defaults: { rulesets: [{ name: main }, { name: main }] }',
    /"defaults\.rulesets" declares "main" twice/,
  ],
  [
    'a bypass actor',
    'defaults: { rulesets: [{ name: main, bypass: [{ teams: [core, Core] }] }] }',
    /"defaults\.rulesets\[0\]\.bypass\[0\]\.teams" declares both/,
  ],
  [
    'a protected branch',
    'defaults: { branch_protection: [{ branch: main }, { branch: main }] }',
    /"defaults\.branch_protection" declares "main" twice/,
  ],
  [
    'a push restriction',
    'defaults: { branch_protection: [{ branch: main, restrict_pushes: { users: [ana, ana] } }] }',
    /"defaults\.branch_protection\[0\]\.restrict_pushes\.users" declares "ana" twice/,
  ],
  [
    'a file path, even on two branches',
    'defaults: { files: [{ path: a, from: seed.txt }, { path: a, from: seed.txt, branch: dev }] }',
    /"defaults\.files" declares "a" twice/,
  ],
  [
    'an ensured branch',
    'defaults: { ensure_branches: [dev, dev] }',
    /"defaults\.ensure_branches" declares "dev" twice/,
  ],
  [
    'a list brought in by a named policy',
    'policies: { base: { labels: [{ name: a }, { name: a }] } }\ndefaults: { policies: [base] }',
    /"defaults\.labels" declares "a" twice/,
  ],
  [
    'an organization ruleset',
    'organization: { rulesets: [{ name: main }, { name: main }] }',
    /"organization\.rulesets" declares "main" twice/,
  ],
  [
    'a team member',
    'organization: { teams: { core: { membership: { members: [ana, ANA] } } } }',
    /"organization\.teams\.core\.membership\.members" declares both "ana" and "ANA"/,
  ],
  [
    'a role holder',
    'organization: { roles: { auditor: { teams: [core, core] } } }',
    /"organization\.roles\.auditor\.teams" declares "core" twice/,
  ],
] as const) {
  test(`${title} listed twice is refused`, () => refused(file(body), message));
}

test('the path names the owner the list belongs to', () => {
  refused(
    'version: 1\nowners: { acme: { defaults: { ensure_branches: [a, a] } } }',
    /"owners\.acme\.defaults\.ensure_branches"/,
  );
});

test('names GitHub tells apart by case stay apart', () => {
  load(
    file(
      'defaults: { ensure_branches: [dev, Dev], milestones: [{ title: v1 }, { title: V1 }], ' +
        'branch_protection: [{ branch: main }, { branch: Main }] }',
    ),
  );
});

test('two layers that name one entry stay valid', () => {
  const config = load(
    file('imports: [base.yml]\ndefaults: { labels: [{ name: bug }] }\nrepos: { site: {} }'),
    { 'base.yml': 'defaults: { labels: [{ name: Bug }] }\n' },
  );
  assert.deepEqual(config.owners[0]?.defaults?.labels, [{ name: 'bug' }]);
});

/** Every other list matched against GitHub by one field, with an entry written twice. */
for (const [path, body] of [
  [
    'defaults.webhooks',
    'defaults: { webhooks: [{ url: "https://a.example/h" }, { url: "https://a.example/h" }] }',
  ],
  [
    'defaults.autolinks',
    'defaults: { autolinks: [{ prefix: A-, url: "https://a.example/<num>" }, { prefix: A-, url: "https://a.example/<num>" }] }',
  ],
  [
    'defaults.environments[0].team_reviewers',
    'defaults: { environments: [{ name: prod, team_reviewers: [core, core] }] }',
  ],
  [
    'defaults.environments[0].protection_apps',
    'defaults: { environments: [{ name: prod, protection_apps: [gate, gate] }] }',
  ],
  [
    'defaults.environments[0].deploy_from.branches',
    'defaults: { environments: [{ name: prod, deploy_from: { branches: [main, main] } }] }',
  ],
  [
    'defaults.environments[0].deploy_from.tags',
    'defaults: { environments: [{ name: prod, deploy_from: { tags: [v1, v1] } }] }',
  ],
  [
    'defaults.security.code_scanning.languages',
    'defaults: { security: { code_scanning: { languages: [python, python] } } }',
  ],
  [
    'defaults.security.secret_scanning_bypass_reviewers',
    'defaults: { security: { secret_scanning_bypass_reviewers: [{ team: core }, { team: core }] } }',
  ],
  [
    'defaults.actions.selected_actions.patterns',
    'defaults: { actions: { selected_actions: { patterns: ["a/*", "a/*"] } } }',
  ],
  [
    'defaults.actions.oidc_subject.claims',
    'defaults: { actions: { oidc_subject: { use_default: false, claims: [repo, repo] } } }',
  ],
  [
    'defaults.interactions.pull_request_cap.bypass',
    'defaults: { interactions: { pull_request_cap: { bypass: [ana, ana] } } }',
  ],
  [
    'organization.webhooks',
    'organization: { webhooks: [{ url: "https://a.example/h" }, { url: "https://a.example/h" }] }',
  ],
  [
    'organization.actions.repositories',
    'organization: { actions: { repositories: [site, site] } }',
  ],
  [
    'organization.actions.self_hosted_runners.repositories',
    'organization: { actions: { self_hosted_runners: { repositories: [site, site] } } }',
  ],
  [
    'organization.actions.selected_actions.patterns',
    'organization: { actions: { selected_actions: { patterns: ["a/*", "a/*"] } } }',
  ],
  [
    'organization.actions.oidc_subject.claims',
    'organization: { actions: { oidc_subject: { claims: [repo, repo] } } }',
  ],
  [
    'organization.actions.oidc_subject.properties',
    'organization: { actions: { oidc_subject: { properties: [kind, kind] } } }',
  ],
  [
    'organization.actions.runner_groups.build.repositories',
    'organization: { actions: { runner_groups: { build: { repositories: [site, site] } } } }',
  ],
  [
    'organization.actions.runner_groups.build.workflows',
    'organization: { actions: { runner_groups: { build: { workflows: [a, a] } } } }',
  ],
  [
    'organization.actions.variables.NAME.repositories',
    'organization: { actions: { variables: { NAME: { value: v, visibility: selected, repositories: [site, site] } } } }',
  ],
  [
    'organization.actions.secrets.NAME.repositories',
    'organization: { actions: { secrets: { NAME: { from_env: OCTOFORM_SECRET_A, visibility: selected, repositories: [site, site] } } } }',
  ],
  [
    'organization.security.configurations[0].repositories',
    'organization: { security: { configurations: [{ name: base, repositories: [site, site] }] } }',
  ],
  [
    'organization.security.immutable_releases.repositories',
    'organization: { security: { immutable_releases: { repositories: [site, site] } } }',
  ],
  [
    'organization.dependabot.repositories',
    'organization: { dependabot: { repositories: [site, site] } }',
  ],
  [
    'organization.dependabot.secrets.NAME.repositories',
    'organization: { dependabot: { secrets: { NAME: { from_env: OCTOFORM_SECRET_A, visibility: selected, repositories: [site, site] } } } }',
  ],
  [
    'organization.codespaces.secrets.NAME.repositories',
    'organization: { codespaces: { secrets: { NAME: { from_env: OCTOFORM_SECRET_A, visibility: selected, repositories: [site, site] } } } }',
  ],
  [
    'organization.copilot.code_review.runner.labels',
    'organization: { copilot: { code_review: { runner: { type: labeled, labels: [a, a] } } } }',
  ],
] as const) {
  test(`${path} with an entry twice is refused`, () => {
    refused(file(body), new RegExp(`"${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" declares`));
  });
}
