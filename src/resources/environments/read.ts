/** Environments as GitHub answers them, reduced to what octoform compares. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { findName, nameKey, sameName } from '../../core/names.js';
import { errorStatus } from '../../transports/errors.js';
import { readFailure } from '../diagnostics.js';
import { paginateAll } from '../../transports/rest.js';
import { readSecrets } from '../secrets.js';
import { readVariables } from '../variables.js';
import {
  APPS_PATH,
  ENVIRONMENTS_PATH,
  ENVIRONMENT_SECRETS_PATH,
  ENVIRONMENT_VARIABLES_PATH,
  PATTERNS_PATH,
  RULES_PATH,
} from './endpoints.js';
import { resolveTeam, resolveUser } from './reviewers.js';
import type {
  DeploymentApp,
  EnvironmentPolicy,
  EnvironmentProtection,
  EnvironmentReferences,
  ExistingDeploymentPattern,
  ExistingEnvironment,
  ExistingProtectionApp,
  NameLookup,
  OnReadError,
} from '../../types/index.js';

interface RawReviewer {
  type: string;
  reviewer?: { id?: number; login?: string; slug?: string };
}

interface RawEnvironment {
  name: string;
  protection_rules?: Array<{
    type: string;
    wait_timer?: number;
    prevent_self_review?: boolean;
    reviewers?: RawReviewer[];
  }>;
  deployment_branch_policy?: EnvironmentProtection['deployment_branch_policy'];
}

export async function listEnvironments(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError?: OnReadError,
): Promise<ExistingEnvironment[] | undefined> {
  try {
    const list = (await paginateAll(octokit, `GET ${ENVIRONMENTS_PATH}`, {
      owner,
      repo,
    })) as RawEnvironment[];
    return list.map((e) => ({
      name: e.name,
      ...storedReviewers(e),
      protection: environmentProtection(e),
    }));
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * Who reviews an environment, or `UNREADABLE` when the rules were not described
 * or hold a reviewer that could not be sent back.
 */
function storedReviewers(
  environment: RawEnvironment,
): Pick<ExistingEnvironment, 'reviewers' | 'team_reviewers' | 'reviewer_ids'> {
  if (!environment.protection_rules) return { reviewers: UNREADABLE };
  const rule = environment.protection_rules.find((r) => r.type === 'required_reviewers');
  const users: string[] = [];
  const teams: string[] = [];
  const ids: Record<string, number> = {};
  for (const { type, reviewer } of rule?.reviewers ?? []) {
    const name = type === 'User' ? reviewer?.login : type === 'Team' ? reviewer?.slug : undefined;
    if (!name) return { reviewers: UNREADABLE };
    (type === 'User' ? users : teams).push(name);
    if (reviewer?.id !== undefined) {
      ids[`${type.toLowerCase()}:${nameKey(name)}`] = reviewer.id;
    }
  }
  return {
    reviewers: users,
    ...(teams.length > 0 ? { team_reviewers: teams } : {}),
    ...(Object.keys(ids).length > 0 ? { reviewer_ids: ids } : {}),
  };
}

/**
 * What an environment enforces besides who reviews it, or `UNREADABLE` when
 * any part of it was not described.
 */
function environmentProtection(
  environment: RawEnvironment,
): EnvironmentProtection | typeof UNREADABLE {
  const rules = environment.protection_rules;
  const branches = environment.deployment_branch_policy;
  if (!rules || branches === undefined) return UNREADABLE;

  const timer = rules.find((r) => r.type === 'wait_timer');
  const review = rules.find((r) => r.type === 'required_reviewers');
  const wait = timer ? timer.wait_timer : 0;
  const selfReview = review ? review.prevent_self_review : false;
  if (typeof wait !== 'number' || typeof selfReview !== 'boolean') return UNREADABLE;
  if (
    branches !== null &&
    (typeof branches.protected_branches !== 'boolean' ||
      typeof branches.custom_branch_policies !== 'boolean')
  ) {
    return UNREADABLE;
  }

  return {
    wait_timer: wait,
    prevent_self_review: selfReview,
    deployment_branch_policy:
      branches === null
        ? null
        : {
            protected_branches: branches.protected_branches,
            custom_branch_policies: branches.custom_branch_policies,
          },
  };
}

/**
 * Add to each declared environment that exists what only its own routes answer,
 * for the parts the policy declares.
 */
export async function readDetails(
  octokit: Octokit,
  owner: string,
  repo: string,
  declarations: readonly EnvironmentPolicy[],
  existing: ExistingEnvironment[],
  failed?: (claim: string, error: unknown) => void,
): Promise<void> {
  for (const declared of declarations) {
    if (declared.mode === 'absent') continue;
    const current = existing.find((e) => sameName(e.name, declared.name));
    if (!current) continue;
    const params = { owner, repo, environment_name: current.name };
    const under =
      (part: string): OnReadError =>
      (error) =>
        failed?.(`environments.${declared.name}.${part}.`, error);

    if (typeof declared.deploy_from === 'object' && declared.deploy_from !== null) {
      current.patterns = await readPatterns(octokit, params, (error) => {
        under('branches')(error);
        under('tags')(error);
      });
    }
    const apps = declared.protection_apps;
    if (apps) {
      current.protection_apps = await readRules(octokit, params, under('protection_apps'));
      const enabled = current.protection_apps;
      if (
        enabled !== UNREADABLE &&
        apps.some((slug) => !enabled.some((app) => sameName(app.slug, slug)))
      ) {
        current.available_apps = await readAvailableApps(octokit, params, under('protection_apps'));
      }
    }
    if (declared.variables) {
      current.variables = await readVariables(
        octokit,
        ENVIRONMENT_VARIABLES_PATH,
        params,
        under('variables'),
      );
    }
    if (declared.secrets) {
      current.secrets = await readSecrets(
        octokit,
        ENVIRONMENT_SECRETS_PATH,
        params,
        under('secrets'),
      );
    }
  }
}

/** The stored patterns; an environment that has none answers that there is nothing there. */
async function readPatterns(
  octokit: Octokit,
  params: Record<string, string>,
  onError: OnReadError,
): Promise<ExistingDeploymentPattern[] | typeof UNREADABLE> {
  try {
    const list = (await paginateAll(octokit, `GET ${PATTERNS_PATH}`, params)) as Array<{
      id: number;
      name: string;
      type?: 'branch' | 'tag';
    }>;
    return list.map(({ id, name, type }) => ({ id, name, type: type ?? 'branch' }));
  } catch (error) {
    if (errorStatus(error) === 404) return [];
    onError(error);
    return UNREADABLE;
  }
}

async function readRules(
  octokit: Octokit,
  params: Record<string, string>,
  onError: OnReadError,
): Promise<ExistingProtectionApp[] | typeof UNREADABLE> {
  try {
    const route: string = `GET ${RULES_PATH}`;
    const { data } = await octokit.request(route, params);
    const rules = (
      data as {
        custom_deployment_protection_rules?: Array<{ id: number; app?: { slug?: string } }>;
      }
    ).custom_deployment_protection_rules;
    if (!rules || rules.some((rule) => !rule.app?.slug)) return UNREADABLE;
    return rules.map((rule) => ({ id: rule.id, slug: rule.app?.slug as string }));
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/** The Apps that can be enabled on one environment. */
export async function readAvailableApps(
  octokit: Octokit,
  params: Record<string, string>,
  onError?: OnReadError,
): Promise<DeploymentApp[] | typeof UNREADABLE> {
  try {
    const list = (await paginateAll(octokit, `GET ${APPS_PATH}`, params)) as DeploymentApp[];
    return list.map(({ id, slug }) => ({ id, slug }));
  } catch (error) {
    onError?.(error);
    return UNREADABLE;
  }
}

/**
 * Resolve the declared reviewers an environment does not already hold, and the
 * protection apps of the environments still to be created.
 *
 * @returns Nothing when there was nothing to look up.
 */
export async function readReferences(
  octokit: Octokit,
  owner: string,
  declarations: readonly EnvironmentPolicy[],
  existing: readonly ExistingEnvironment[],
): Promise<EnvironmentReferences | undefined> {
  const references: EnvironmentReferences = { users: {}, teams: {}, apps: {} };
  let asked = false;
  const look = async (
    found: Record<string, NameLookup>,
    name: string,
    resolve: () => Promise<number>,
  ): Promise<void> => {
    if (findName(Object.keys(found), name) !== undefined) return;
    asked = true;
    try {
      found[nameKey(name)] = { id: await resolve() };
    } catch (error) {
      found[nameKey(name)] = lookupProblem(error as Error);
    }
  };

  for (const declared of declarations) {
    if (declared.mode === 'absent') continue;
    const current = existing.find((e) => sameName(e.name, declared.name));
    const stored =
      current?.reviewers === UNREADABLE
        ? undefined
        : { users: current?.reviewers ?? [], teams: current?.team_reviewers ?? [] };
    if (stored) {
      for (const login of declared.reviewers ?? []) {
        if (stored.users.some((held) => sameName(held, login))) continue;
        await look(references.users, login, () => resolveUser(octokit, login));
      }
      for (const slug of declared.team_reviewers ?? []) {
        if (stored.teams.some((held) => sameName(held, slug))) continue;
        await look(references.teams, slug, () => resolveTeam(octokit, owner, slug));
      }
    }
    if (current) continue;
    for (const slug of declared.protection_apps ?? []) {
      await lookUpApp(octokit, slug, references.apps);
      asked = true;
    }
  }
  return asked ? references : undefined;
}

/** A reviewer that does not exist and one that could not be read call for different things. */
function lookupProblem(error: Error): NameLookup {
  const code =
    errorStatus(error.cause) === 404 ? 'reference.not-found' : readFailure(error.cause).code;
  return { problem: error.message, code };
}

/** An App that could not be read for another reason than not existing is left out. */
async function lookUpApp(
  octokit: Octokit,
  slug: string,
  found: Record<string, NameLookup>,
): Promise<void> {
  try {
    const { data } = await octokit.request('GET /apps/{app_slug}', { app_slug: slug });
    const id = (data as { id?: number } | null)?.id;
    if (id !== undefined) found[nameKey(slug)] = { id };
  } catch (error) {
    if (errorStatus(error) === 404) {
      found[nameKey(slug)] = {
        problem: `cannot resolve protection app "${slug}": there is no GitHub App by that slug that this token can see`,
      };
    }
  }
}
