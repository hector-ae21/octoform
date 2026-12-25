import type { Octokit } from '@octokit/rest';
import { EXIT_BLOCKED, EXIT_FAILED, EXIT_SUCCESS } from '../cli-exit-codes.js';
import { applyOwner } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import type { AppliedChange, Change } from '../types/index.js';

/**
 * Carry out every planned change of one owner.
 *
 * The organization goes first: its base permission is a floor under every
 * repository, so lowering it before the per-repository grants run means the
 * run never briefly grants more than the policy asks for. Changes several
 * repositories can share a request for go next, as property values do, because
 * a value decides which organization rules govern a repository, and the
 * repositories follow.
 *
 * Never rejects on a failed request: every planned change id ends with exactly
 * one outcome, `failed` when its stage raised or reported nothing for it.
 *
 * @param octokit - Authenticated client.
 * @param owner - The account the changes belong to.
 * @param changes - The unblocked changes of a plan.
 * @param options - How many repositories to apply to at once, and the ids of
 *   planned changes left out of `changes` because they cannot be made.
 */
export async function executeChanges(
  octokit: Octokit,
  owner: string,
  changes: Change[],
  options: { concurrency?: number; failed?: ReadonlySet<string> } = {},
): Promise<AppliedChange[]> {
  return applyOwner(RESOURCES, { octokit, owner }, changes, options);
}

/**
 * The exit status of a run that applied something: failed outranks blocked,
 * whether planning refused the change or a prerequisite stopped it.
 *
 * @param results - One outcome per planned change.
 * @param plannedBlocked - Changes planning already refused to hand over.
 */
export function outcomeStatus(results: readonly AppliedChange[], plannedBlocked: number): number {
  if (results.some((result) => result.outcome === 'failed')) return EXIT_FAILED;
  const unattempted = results.some((result) => result.outcome === 'blocked');
  return unattempted || plannedBlocked > 0 ? EXIT_BLOCKED : EXIT_SUCCESS;
}
