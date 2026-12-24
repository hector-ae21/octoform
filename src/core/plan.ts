import { planResources } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import type { Change, PlanOptions, PolicySet, RepoDetail } from '../types/index.js';

export type { PlanOptions } from '../types/index.js';

/**
 * Compare one repository against its resolved policy.
 *
 * Only settings the policy actually manages are considered: an absent or
 * cancelled value is not a difference, it is an instruction to look away.
 */
export function planRepo(
  owner: string,
  repo: RepoDetail,
  policy: PolicySet,
  options: PlanOptions,
): Change[] {
  if (policy.manage === false) return [];

  /**
   * An archived repository refuses every write, so there is nothing to plan
   * against it — unless the policy asks for it to be unarchived, which is the
   * one change that can still be made. Everything else planned in that same
   * run waits for it through the dependency graph.
   */
  if (repo.archived && policy.repo?.archived !== false) return [];

  return planResources(RESOURCES, 'repository', {
    owner,
    repo: repo.name,
    policy,
    target: repo,
    held: repo.structure ?? {},
    options,
  });
}
