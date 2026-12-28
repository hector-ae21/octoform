import type { Octokit } from '@octokit/rest';
import { checkConcurrency } from '../core/concurrency.js';
import { classicScopesOf } from '../cli/arguments.js';
import { findRepository, refuseUnknownType, resolveSelection } from '../cli/selection.js';
import {
  DEFAULT_PLAN_EXPIRY_MINUTES,
  buildPlanArtifact,
  checkPlanTarget,
  writePlanArtifact,
} from '../config/plan-artifact.js';
import { ConfigError, loadConfigWithSources } from '../config/resolve.js';
import { authenticatedLogin, discoverOwner } from '../github/client.js';
import { packageVersion } from '../shared/version.js';
import { requireScopes } from '../transports/rest.js';
import { planOwner } from './plan.js';
import type {
  OwnerScope,
  PlanArtifact,
  PlanResult,
  SavePlanOptions,
  SavedPlan,
  SavedPlanOwner,
} from '../types/index.js';

/** One owner's plan with the numeric id a saved plan records for it. */
export interface IdentifiedPlan {
  result: PlanResult;
  id: number;
}

/** What a saved plan is built from. */
export interface SavedPlanSources {
  configPath: string;
  sourceDigests: Record<string, string>;
  /** Every selected owner, each of which has an entry in `plans`. */
  owners: OwnerScope[];
  plans: ReadonlyMap<string, IdentifiedPlan>;
  octoformVersion: string;
  expiryMinutes: number | undefined;
}

/** Ask GitHub for the id of an owner that has been planned. */
export async function identifyPlan(
  octokit: Octokit,
  owner: string,
  result: PlanResult,
): Promise<IdentifiedPlan> {
  return { result, id: (await discoverOwner(octokit, owner)).id };
}

/** Build the saved plan as the authenticated account, and write it to `path`. */
export async function writeSavedPlan(
  octokit: Octokit,
  path: string,
  sources: SavedPlanSources,
): Promise<PlanArtifact> {
  const plans = [...sources.plans];
  const artifact = buildPlanArtifact(
    await authenticatedLogin(octokit),
    sources.configPath,
    sources.sourceDigests,
    sources.owners,
    new Map(plans.map(([owner, plan]) => [owner, plan.result])),
    new Map(plans.map(([owner, plan]) => [owner, plan.id])),
    sources.octoformVersion,
    sources.expiryMinutes,
  );
  writePlanArtifact(path, artifact);
  return artifact;
}

/**
 * Plan the selected owners and save the plan to a file, as
 * `octoform plan --out` does, for {@link applySavedPlan} or
 * `octoform apply --plan` to apply. Nothing on GitHub is changed and nothing
 * is printed. The client's own notices, such as a rate-limit wait, go where it
 * was created to send them.
 *
 * The file replaces a regular file already at `path`, and only its owner can
 * read it where the system supports that.
 *
 * @param configPath - The configuration file. A saved plan records it and is
 *   only applied while it is unchanged.
 * @param path - Where the plan is written.
 * @throws ConfigError when the configuration, the selection, the path or
 *   `options.concurrency` is refused.
 * @throws When an owner cannot be planned, in which case no file is written.
 *
 * @example
 * ```ts
 * const { artifact, owners } = await savePlan(createClient(), 'octoform.yml', 'plan.json', {
 *   expiryMinutes: 30,
 * });
 * ```
 */
export async function savePlan(
  octokit: Octokit,
  configPath: string,
  path: string,
  options: SavePlanOptions = {},
): Promise<SavedPlan> {
  checkConcurrency(options.concurrency);
  const expiryMinutes = options.expiryMinutes ?? DEFAULT_PLAN_EXPIRY_MINUTES;
  if (!Number.isInteger(expiryMinutes) || expiryMinutes < 1) {
    throw new ConfigError('"expiryMinutes" must be a positive integer.', 'usage.invalid-value');
  }
  const { config, sourceDigests } = loadConfigWithSources(configPath);
  refuseUnknownType(config, { type: options.type });
  checkPlanTarget(path);
  const selection = await resolveSelection(octokit, config, {
    owners: [...(options.owners ?? [])],
    repo: options.repo,
  });
  if (selection.owners.length === 0) {
    throw new ConfigError('No owner matches the current selection.', 'config.unknown-selection');
  }
  await requireScopes(octokit, classicScopesOf('plan'));
  await findRepository(octokit, selection);

  const plans = new Map<string, IdentifiedPlan>();
  const owners: SavedPlanOwner[] = [];
  for (const scope of selection.owners) {
    const result = await planOwner(
      octokit,
      scope,
      { repo: selection.repoName, type: options.type, concurrency: options.concurrency },
      { quiet: true, reuseReads: true },
    );
    plans.set(scope.owner, await identifyPlan(octokit, scope.owner, result));
    owners.push({ owner: scope.owner, plan: result });
  }
  const artifact = await writeSavedPlan(octokit, path, {
    configPath,
    sourceDigests,
    owners: selection.owners,
    plans,
    octoformVersion: packageVersion(),
    expiryMinutes,
  });
  return { artifact, owners };
}
