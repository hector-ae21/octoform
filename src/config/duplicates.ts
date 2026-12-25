/**
 * Finds a list that names one thing twice.
 *
 * Each of these lists is matched against GitHub by one field, so two entries
 * for the same thing plan the same change twice, or ask for a state GitHub
 * cannot hold and that every later plan would report again. A narrower layer
 * replaces these lists instead of adding to them, so naming an entry in two
 * layers is not a duplicate.
 */

import { nameKey } from '../core/names.js';
import { fingerprint } from '../core/fingerprint.js';
import type { OwnerScope, PolicySet, RulesetPolicy } from '../types/index.js';

/** The form two spellings of one entry share. */
type Comparison = (value: string) => string;

/** URLs of webhooks, two spellings of which can be one. */
const address: Comparison = (value) => new URL(value).href;

/** Branches, paths, titles and ruleset names, which are matched as written. */
const exact: Comparison = (value) => value;

/**
 * Check every list of one resolved owner.
 *
 * @param scope - The owner, with its named policies already expanded.
 * @param prefix - Where the owner is declared, such as `owners.acme.`.
 * @returns What is wrong with the first list that repeats an entry, naming
 *   both, or `undefined` when none does.
 */
export function duplicateProblem(scope: OwnerScope, prefix: string): string | undefined {
  const problems: string[] = [];
  const refuse = (values: readonly unknown[] | undefined, path: string, key = nameKey): void => {
    const seen = new Map<string, string>();
    for (const value of values ?? []) {
      if (value === undefined || value === null) continue;
      const written = String(value);
      const other = seen.get(key(written));
      if (other !== undefined) {
        const problem =
          other === written
            ? `declares "${written}" twice`
            : `declares both "${other}" and "${written}", which are one name to GitHub`;
        problems.push(`"${prefix}${path}" ${problem}. Keep one of them.`);
      }
      seen.set(key(written), written);
    }
  };

  const ruleset = (declared: RulesetPolicy, path: string): void => {
    for (const [index, bypass] of (declared.bypass ?? []).entries()) {
      for (const actors of ['users', 'teams', 'apps', 'roles'] as const) {
        refuse(bypass[actors], `${path}.bypass[${index}].${actors}`);
      }
    }
  };

  const rulesets = (declared: readonly RulesetPolicy[] | undefined, path: string): void => {
    refuse(
      declared?.map((entry) => entry.name),
      path,
      exact,
    );
    for (const [index, entry] of (declared ?? []).entries()) ruleset(entry, `${path}[${index}]`);
  };

  const policySet = (policy: PolicySet | null | undefined, path: string): void => {
    if (!policy) return;
    refuse(
      policy.webhooks?.map((webhook) => webhook.url),
      `${path}.webhooks`,
      address,
    );
    refuse(
      policy.autolinks?.map((autolink) => autolink.prefix),
      `${path}.autolinks`,
    );
    /** Compared and named by fingerprint, without repeating the key. */
    refuse(
      policy.deploy_keys?.map((entry) => fingerprint(entry.key)),
      `${path}.deploy_keys`,
      exact,
    );
    refuse(
      policy.labels?.map((label) => label.name),
      `${path}.labels`,
    );
    refuse(
      policy.milestones?.map((milestone) => milestone.title),
      `${path}.milestones`,
      exact,
    );
    refuse(
      policy.environments?.map((environment) => environment.name),
      `${path}.environments`,
    );
    for (const [index, environment] of (policy.environments ?? []).entries()) {
      const at = `${path}.environments[${index}]`;
      refuse(environment.reviewers, `${at}.reviewers`);
      refuse(environment.team_reviewers, `${at}.team_reviewers`);
      refuse(environment.protection_apps, `${at}.protection_apps`);
      const source = environment.deploy_from;
      if (typeof source === 'object') {
        refuse(source?.branches, `${at}.deploy_from.branches`, exact);
        refuse(source?.tags, `${at}.deploy_from.tags`, exact);
      }
    }
    refuse(
      policy.security?.code_scanning?.languages,
      `${path}.security.code_scanning.languages`,
      exact,
    );
    refuse(
      policy.security?.secret_scanning_bypass_reviewers?.map(({ team, role }) =>
        team === undefined || team === null ? `role ${role}` : `team ${team}`,
      ),
      `${path}.security.secret_scanning_bypass_reviewers`,
    );
    refuse(
      policy.actions?.selected_actions?.patterns ?? undefined,
      `${path}.actions.selected_actions.patterns`,
      exact,
    );
    refuse(
      policy.actions?.oidc_subject?.claims ?? undefined,
      `${path}.actions.oidc_subject.claims`,
      exact,
    );
    rulesets(policy.rulesets ?? undefined, `${path}.rulesets`);
    refuse(
      policy.branch_protection?.map((protection) => protection.branch),
      `${path}.branch_protection`,
      exact,
    );
    for (const [index, protection] of (policy.branch_protection ?? []).entries()) {
      for (const field of [
        'dismissal_restrictions',
        'bypass_pull_request_allowances',
        'restrict_pushes',
      ] as const) {
        for (const actors of ['users', 'teams', 'apps'] as const) {
          refuse(
            protection[field]?.[actors],
            `${path}.branch_protection[${index}].${field}.${actors}`,
          );
        }
      }
    }
    refuse(
      policy.files?.map((entry) => entry.path),
      `${path}.files`,
      exact,
    );
    refuse(policy.ensure_branches, `${path}.ensure_branches`, exact);
    refuse(
      policy.interactions?.pull_request_cap?.bypass,
      `${path}.interactions.pull_request_cap.bypass`,
    );
  };

  policySet(scope.defaults, 'defaults');
  for (const [name, policy] of Object.entries(scope.types ?? {}))
    policySet(policy, `types.${name}`);
  for (const [name, policy] of Object.entries(scope.repos ?? {}))
    policySet(policy, `repos.${name}`);

  rulesets(scope.organization?.rulesets, 'organization.rulesets');
  refuse(
    scope.organization?.webhooks?.map((webhook) => webhook.url),
    'organization.webhooks',
    address,
  );
  const actions = scope.organization?.actions;
  const at = 'organization.actions';
  refuse(actions?.repositories ?? undefined, `${at}.repositories`);
  refuse(
    actions?.self_hosted_runners?.repositories ?? undefined,
    `${at}.self_hosted_runners.repositories`,
  );
  refuse(
    actions?.selected_actions?.patterns ?? undefined,
    `${at}.selected_actions.patterns`,
    exact,
  );
  refuse(actions?.oidc_subject?.claims ?? undefined, `${at}.oidc_subject.claims`, exact);
  refuse(actions?.oidc_subject?.properties ?? undefined, `${at}.oidc_subject.properties`);
  for (const [name, group] of Object.entries(actions?.runner_groups ?? {})) {
    refuse(group?.repositories ?? undefined, `${at}.runner_groups.${name}.repositories`);
    refuse(group?.workflows ?? undefined, `${at}.runner_groups.${name}.workflows`, exact);
  }
  for (const [name, variable] of Object.entries(actions?.variables ?? {})) {
    if (typeof variable !== 'object') continue;
    refuse(variable?.repositories, `${at}.variables.${name}.repositories`);
  }
  for (const [name, secret] of Object.entries(actions?.secrets ?? {})) {
    refuse(secret?.repositories, `${at}.secrets.${name}.repositories`);
  }
  const security = scope.organization?.security;
  refuse(
    security?.configurations?.map((configuration) => configuration.name),
    'organization.security.configurations',
  );
  for (const [index, configuration] of (security?.configurations ?? []).entries()) {
    refuse(
      configuration.repositories,
      `organization.security.configurations[${index}].repositories`,
    );
  }
  refuse(
    security?.immutable_releases?.repositories,
    'organization.security.immutable_releases.repositories',
  );
  const dependabot = scope.organization?.dependabot;
  refuse(dependabot?.repositories ?? undefined, 'organization.dependabot.repositories');
  for (const [name, secret] of Object.entries(dependabot?.secrets ?? {})) {
    refuse(secret?.repositories, `organization.dependabot.secrets.${name}.repositories`);
  }
  const codespaces = scope.organization?.codespaces;
  for (const [name, secret] of Object.entries(codespaces?.secrets ?? {})) {
    refuse(secret?.repositories, `organization.codespaces.secrets.${name}.repositories`);
  }
  refuse(
    scope.organization?.copilot?.code_review?.runner?.labels,
    'organization.copilot.code_review.runner.labels',
  );
  for (const [slug, team] of Object.entries(scope.organization?.teams ?? {})) {
    for (const role of ['maintainers', 'members'] as const) {
      refuse(team?.membership?.[role], `organization.teams.${slug}.membership.${role}`);
    }
  }
  for (const [role, holders] of Object.entries(scope.organization?.roles ?? {})) {
    for (const kind of ['users', 'teams'] as const) {
      refuse(holders?.[kind], `organization.roles.${role}.${kind}`);
    }
  }
  return problems[0];
}
