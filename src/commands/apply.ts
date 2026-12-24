import type { Octokit } from '@octokit/rest';
import { confirm } from '../cli-prompt.js';
import { EXIT_BLOCKED, EXIT_CHANGES_PENDING, EXIT_SUCCESS } from '../cli-exit-codes.js';
import { plan } from './plan.js';
import { executeChanges, outcomeStatus, reportOutcomes } from './execute.js';
import { formatChange, groupByRepo, printable } from '../report/format.js';
import type {
  AppliedChange,
  ApplyOptions,
  ApplyRunResult,
  ApplySummary,
  OwnerScope,
} from '../types/index.js';

export type { ApplyOptions, ApplyRunResult } from '../types/index.js';

/**
 * Compute the same diff `plan` would, show it, ask before doing anything, and
 * only then call the GitHub API.
 *
 * Reuses `plan` for the diff itself rather than recomputing it, so `apply`
 * can never disagree with what `octoform plan` just told you it would do.
 */
export async function apply(
  octokit: Octokit,
  scope: OwnerScope,
  options: ApplyOptions = {},
): Promise<ApplyRunResult> {
  const { changes, blocked } = await plan(
    octokit,
    scope,
    { repo: options.repo, type: options.type, concurrency: options.concurrency },
    { quiet: true },
  );

  if (changes.length === 0) {
    console.log(
      blocked.length > 0
        ? `Nothing to apply. ${blocked.length} change(s) are blocked — run 'octoform plan' to see why.`
        : 'Nothing to apply. Every matching repository already matches the configuration.',
    );
    return {
      status: blocked.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS,
      summary: { applied: 0, failed: 0, blocked: blocked.length },
    };
  }

  console.log(`${changes.length} change(s) to apply:\n`);
  for (const [repoName, group] of groupByRepo(changes)) {
    console.log(`  ${printable(repoName)}`);
    for (const change of group) console.log(`    ${formatChange(change)}`);
    console.log('');
  }
  if (blocked.length > 0) {
    console.log(
      `(${blocked.length} more are blocked and will not be attempted — see 'octoform plan')\n`,
    );
  }

  if (!options.yes && !(await confirm(`Apply ${changes.length} change(s)?`))) {
    console.log('Aborted. Nothing was changed.');
    return {
      status: EXIT_CHANGES_PENDING,
      summary: { applied: 0, failed: 0, blocked: blocked.length },
    };
  }

  console.log('');
  const results = await executeChanges(octokit, scope.owner, changes, {
    concurrency: options.concurrency,
  });
  reportOutcomes(results, (result) => result.repo ?? scope.owner);
  return {
    status: outcomeStatus(results, blocked.length),
    summary: summarizeApply(results, blocked.length),
  };
}

/**
 * Reduce an apply run's results to the counts that matter.
 *
 * `blockedCount` carries what planning already refused to hand over. Anything
 * this run stopped attempting, because a prerequisite failed part way through,
 * is added to it: both were left alone for the same reason, and counting them
 * apart would suggest one of them might have been half-applied.
 */
export function summarizeApply(results: AppliedChange[], blockedCount: number): ApplySummary {
  const applied = results.filter((r) => r.outcome === 'applied').length;
  const failed = results.filter((r) => r.outcome === 'failed').length;
  const unattempted = results.filter((r) => r.outcome === 'blocked').length;
  return { applied, failed, blocked: blockedCount + unattempted };
}
