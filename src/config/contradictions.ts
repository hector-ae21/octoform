/**
 * Finds keys that cannot hold together in the policy a repository resolves to,
 * which no single layer shows.
 */

import { entryNamed, nameKey } from '../core/names.js';
import { mergeByShape } from './merge.js';
import { POLICY_SET } from './shape.js';
import type {
  CopilotRunnerPolicy,
  OrganizationActionsPolicy,
  OrganizationSecurityPolicy,
  OwnerScope,
  PolicySet,
} from '../types/index.js';

/**
 * Check the combinations of layers a repository of one owner can resolve to.
 *
 * A repository entry that states no type may take any type, or none, from a
 * custom property, so it is refused only when every one of those combinations
 * is contradictory.
 *
 * @param scope - The owner, with its named policies already expanded.
 * @param prefix - Where the owner is declared, such as `owners.acme.`.
 * @returns What is wrong with the first contradictory combination, naming the
 *   keys, or `undefined` when there is none.
 */
export function contradictionProblem(scope: OwnerScope, prefix: string): string | undefined {
  const organization = organizationActionsProblem(scope.organization?.actions);
  if (organization) return `"${prefix}organization.actions" has ${organization}`;
  const { repositories, secrets } = scope.organization?.dependabot ?? {};
  const dependabot = accessProblem([], [['secrets', secrets]], repositories ?? []);
  if (dependabot) return `"${prefix}organization.dependabot" has ${dependabot}`;
  const stored = scope.organization?.codespaces?.secrets;
  const codespaces = accessProblem([], [['secrets', stored]], []);
  if (codespaces) return `"${prefix}organization.codespaces" has ${codespaces}`;
  const runner = copilotRunnerProblem(scope.organization?.copilot?.code_review?.runner);
  if (runner) return `"${prefix}organization.copilot.code_review.runner" has ${runner}`;
  const security = organizationSecurityProblem(scope.organization?.security);
  if (security) return `"${prefix}organization.security" has ${security}`;
  const combine = (...layers: Array<PolicySet | undefined>): PolicySet =>
    layers.reduce<PolicySet>((held, layer) => mergeByShape(POLICY_SET, held, layer), {});
  const types = Object.keys(scope.types ?? {});
  const described = (where: string, problem: string): string =>
    `"${prefix}${where}" resolves to ${problem}`;

  for (const type of [undefined, ...types]) {
    const problem = policyProblem(combine(scope.defaults, type ? scope.types?.[type] : undefined));
    if (problem) return described(type ? `types.${type}` : 'defaults', problem);
  }

  for (const name of Object.keys(scope.repos ?? {})) {
    const { type: declared, ...entry } = entryNamed(scope.repos, name)?.[1] ?? {};
    const candidates = declared ? [declared] : [undefined, ...types];
    const problems = candidates.map((type) =>
      policyProblem(combine(scope.defaults, type ? scope.types?.[type] : undefined, entry)),
    );
    if (problems.every((problem) => problem !== undefined)) {
      return described(`repos.${name}`, problems[0] as string);
    }
  }
  return undefined;
}

function copilotRunnerProblem(runner: CopilotRunnerPolicy | undefined): string | undefined {
  const { type, labels, group } = runner ?? {};
  if (group === '') return 'an empty "group". Name one, or leave "group" out.';
  if (labels && (labels.length === 0 || labels.includes(''))) {
    return 'empty "labels". Name them, or leave "labels" out.';
  }
  if (type === 'labeled' && !labels && !group) {
    return '"type: labeled" without "labels" or "group". Declare one of them.';
  }
  if (type === 'standard' && (labels || group)) {
    return '"type: standard" with "labels" or "group", which only a labeled runner takes.';
  }
  return undefined;
}

/** The kinds of new repository each value of `default_for` takes. */
const DEFAULT_KINDS: Readonly<Record<string, readonly string[]>> = {
  all: ['public', 'private_and_internal'],
  public: ['public'],
  private_and_internal: ['private_and_internal'],
};

function organizationSecurityProblem(
  security: OrganizationSecurityPolicy | undefined,
): string | undefined {
  if (!security) return undefined;
  const claimed = new Set<string>();
  const attached = new Set<string>();
  for (const configuration of security.configurations ?? []) {
    if (configuration.mode === 'absent') continue;
    for (const kind of DEFAULT_KINDS[configuration.default_for ?? ''] ?? []) {
      if (claimed.has(kind)) {
        return (
          `two configurations with "default_for" covering ${kind} repositories. ` +
          'Only one can be the default for them.'
        );
      }
      claimed.add(kind);
    }
    for (const name of new Set((configuration.repositories ?? []).map(nameKey))) {
      if (attached.has(name)) {
        return `the repository "${name}" in two configurations. A repository has only one.`;
      }
      attached.add(name);
    }
  }
  const { enforced_repositories: enforced, repositories } = security.immutable_releases ?? {};
  return repositories && enforced !== 'selected'
    ? '"immutable_releases.repositories" without "enforced_repositories: selected". ' +
        'Declare it, or set "repositories" to null.'
    : undefined;
}

function organizationActionsProblem(
  actions: OrganizationActionsPolicy | undefined,
): string | undefined {
  if (!actions) return undefined;
  const managed = (value: unknown): boolean => value !== undefined && value !== null;
  const selections: Array<[string, OrganizationActionsPolicy['self_hosted_runners']]> = [
    ['', actions],
    ['self_hosted_runners.', actions.self_hosted_runners],
  ];
  for (const [at, held] of selections) {
    if (managed(held?.repositories) && held?.enabled_repositories !== 'selected') {
      return (
        `"${at}repositories" without "${at}enabled_repositories: selected". ` +
        `Declare it, or set "${at}repositories" to null.`
      );
    }
  }
  if (
    actions.allowed_actions !== 'selected' &&
    Object.values(actions.selected_actions ?? {}).some(managed)
  ) {
    return (
      `"selected_actions" with "allowed_actions" ${actions.allowed_actions ?? 'unset'}. ` +
      'Declare "allowed_actions: selected", or set the keys of "selected_actions" to null.'
    );
  }

  const groups: AccessEntry[] = [];
  for (const [name, group] of Object.entries(actions.runner_groups ?? {})) {
    if (group && group.mode !== 'absent') groups.push([`runner_groups.${name}`, group]);
  }
  return accessProblem(
    groups,
    [
      ['variables', actions.variables],
      ['secrets', actions.secrets],
    ],
    [...(actions.repositories ?? []), ...(actions.self_hosted_runners?.repositories ?? [])],
  );
}

type AccessEntry = [string, { visibility?: unknown; repositories?: string[] | null }];

/**
 * What is wrong with who the organization lets use something.
 *
 * @param entries - What takes a visibility and a list, by its key.
 * @param kinds - Maps of named entries, where `selected` needs a list.
 * @param listed - Every other repository name the settings list.
 */
function accessProblem(
  entries: AccessEntry[],
  kinds: ReadonlyArray<readonly [string, Readonly<Record<string, unknown>> | undefined]>,
  listed: readonly string[],
): string | undefined {
  for (const [kind, held] of kinds) {
    for (const [name, value] of Object.entries(held ?? {})) {
      if (!value || typeof value === 'string') continue;
      const entry = value as AccessEntry[1] & { mode?: string };
      if (entry.mode === 'absent') continue;
      if (entry.visibility === 'selected' && !entry.repositories) {
        return `"${kind}.${name}.visibility: selected" without "repositories". List them.`;
      }
      entries.push([`${kind}.${name}`, entry]);
    }
  }
  for (const [at, { visibility, repositories }] of entries) {
    if (
      repositories &&
      visibility !== undefined &&
      visibility !== null &&
      visibility !== 'selected'
    ) {
      return (
        `"${at}.repositories" with "visibility: ${String(visibility)}". ` +
        'Declare "visibility: selected", or remove the list.'
      );
    }
  }

  const named = [...listed, ...entries.flatMap(([, entry]) => entry.repositories ?? [])].find(
    (name) => String(name).includes('/'),
  );
  return named === undefined
    ? undefined
    : `the repository "${named}". Name repositories without their owner.`;
}

function policyProblem(policy: PolicySet): string | undefined {
  return (
    actionsProblem(policy) ??
    environmentsProblem(policy) ??
    pagesProblem(policy) ??
    autolinksProblem(policy) ??
    securityProblem(policy)
  );
}

function securityProblem({ manage, security }: PolicySet): string | undefined {
  if (manage === false || !security) return undefined;
  const managed = (value: unknown): boolean => value !== undefined && value !== null;
  if (managed(security.advanced_security) && managed(security.code_security)) {
    return (
      '"security.advanced_security" with "security.code_security". ' +
      'GitHub sells one or the other, so set one of them to null.'
    );
  }
  if (security.ai_scan?.scheduled === true && security.ai_scan.repository === false) {
    return (
      '"security.ai_scan.scheduled: true" with "security.ai_scan.repository: false". ' +
      'The scheduled scan needs the repository scan, so declare it true or remove it.'
    );
  }
  const dependent = [
    ['code_scanning', 'code_scanning_default_setup'],
    ['secret_scanning_bypass_reviewers', 'secret_scanning_delegated_bypass'],
  ] as const;
  for (const [held, protection] of dependent) {
    const value = security[held];
    const declared = Array.isArray(value) || Object.values(value ?? {}).some(managed);
    if (declared && security[protection] === false) {
      return (
        `"security.${held}" with "security.${protection}: false". ` +
        `Declare it true, or set "${held}" to null.`
      );
    }
  }
  return undefined;
}

function pagesProblem({ manage, pages }: PolicySet): string | undefined {
  if (manage === false || !pages) return undefined;
  const managed = (value: unknown): boolean => value !== undefined && value !== null;
  const { mode, build, source } = pages;
  if (mode === 'absent') {
    return Object.entries(pages).some(([key, value]) => key !== 'mode' && managed(value))
      ? '"pages.mode: absent" with other keys of "pages". Remove them, or set them to null.'
      : undefined;
  }
  if (source && build !== 'branch') {
    return (
      `"pages.source" with "pages.build" ${build ?? 'unset'}. ` +
      'Declare "pages.build: branch", or set "pages.source" to null.'
    );
  }
  return build === 'branch' && !source?.branch
    ? '"pages.build: branch" without "pages.source.branch". Declare it.'
    : undefined;
}

function autolinksProblem({ manage, autolinks }: PolicySet): string | undefined {
  if (manage === false) return undefined;
  const present = (autolinks ?? []).filter(({ mode }) => mode !== 'absent');
  for (const [index, { prefix }] of present.entries()) {
    const other = present.find(
      (entry, at) => at !== index && nameKey(entry.prefix).startsWith(nameKey(prefix)),
    );
    if (other) {
      return (
        `the autolink prefixes "${prefix}" and "${other.prefix}", where one starts with the other. ` +
        'GitHub refuses that, so keep one of them.'
      );
    }
  }
  return undefined;
}

function environmentsProblem({ manage, environments }: PolicySet): string | undefined {
  if (manage === false) return undefined;
  for (const environment of environments ?? []) {
    if (environment.mode === 'absent') continue;
    const { name, reviewers, team_reviewers: teams, deploy_from: source } = environment;
    if ((reviewers?.length ?? 0) + (teams?.length ?? 0) > 6) {
      return (
        `environment "${name}" with more than six reviewers. ` +
        '"reviewers" and "team_reviewers" together hold at most six.'
      );
    }
    if (typeof source === 'object' && source !== null && !source.branches && !source.tags) {
      return (
        `environment "${name}" with a "deploy_from" that lists nothing. ` +
        'Name "branches" or "tags", or write any or protected_branches.'
      );
    }
  }
  return undefined;
}

function actionsProblem({ manage, actions }: PolicySet): string | undefined {
  if (manage === false || !actions) return undefined;
  const managed = (value: unknown): boolean => value !== undefined && value !== null;

  if (
    actions.allowed_actions !== 'selected' &&
    Object.values(actions.selected_actions ?? {}).some(managed)
  ) {
    const held = actions.allowed_actions ?? 'unset';
    return (
      `"actions.selected_actions" with "actions.allowed_actions" ${held}. ` +
      'Declare "actions.allowed_actions: selected", or set the keys of "selected_actions" to null.'
    );
  }
  if (actions.oidc_subject?.use_default === true && managed(actions.oidc_subject.claims)) {
    return (
      '"actions.oidc_subject.claims" with "actions.oidc_subject.use_default: true". ' +
      'Declare "use_default: false", or set "claims" to null.'
    );
  }
  return undefined;
}
