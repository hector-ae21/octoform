import { isExcluded, resolvePolicy } from '../config/resolve.js';
import { planResources } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import type {
  Change,
  LeftAloneReason,
  OwnerScope,
  PlanOptions,
  PolicySet,
  RepoDetail,
  RepoState,
} from '../types/index.js';

export type { PlanOptions } from '../types/index.js';

/**
 * Why a policy leaves a repository alone, or `undefined` when it does not.
 *
 * An archived repository refuses every write, unless the policy asks for it to
 * be unarchived, which is the one change that can still be made. Everything
 * else planned in that same run waits for it through the dependency graph.
 */
export function policyLeavesAlone(
  repo: Pick<RepoState, 'archived'>,
  policy: PolicySet,
): 'archived' | 'unmanaged' | undefined {
  if (repo.archived && policy.repo?.archived !== false) return 'archived';
  return policy.manage === false ? 'unmanaged' : undefined;
}

/** Why the configuration has a repository left alone, its exclusions included. */
export function leftAlone(scope: OwnerScope, repo: RepoState): LeftAloneReason | undefined {
  if (isExcluded(scope, repo.name)) return 'excluded';
  return policyLeavesAlone(repo, resolvePolicy(scope, repo));
}

/**
 * Compare one repository against its resolved policy.
 *
 * Only settings the policy actually manages are considered: an absent or
 * canceled value is not a difference, it is an instruction to look away.
 */
export function planRepo(
  owner: string,
  repo: RepoDetail,
  policy: PolicySet,
  options: PlanOptions,
): Change[] {
  if (policyLeavesAlone(repo, policy)) return [];

  return planResources(RESOURCES, 'repository', {
    owner,
    repo: repo.name,
    policy,
    target: repo,
    held: repo.structure ?? {},
    options,
  });
}
