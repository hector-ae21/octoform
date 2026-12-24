import type { Octokit } from '@octokit/rest';
import { EXIT_BLOCKED, EXIT_CHANGES_PENDING, EXIT_SUCCESS } from '../cli-exit-codes.js';
import { plan, reportSkipped, reportUnexamined } from './plan.js';
import { worstStatus } from '../exit-status.js';
import { executeChanges, outcomeStatus, reportOutcomes } from './execute.js';
import {
  confirmChanges,
  formatListed,
  recapDestructive,
  refuseUnauthorized,
  riskSummary,
} from './confirmation.js';
import { groupByRepo, printable } from '../report/format.js';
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
 *
 * Destructive changes need the owner login typed, or `allowDestructive`; with
 * `yes` and without it nothing is applied for the owner and the status is 4.
 *
 * A repository that could not be examined is named and counted, and keeps the
 * status from being a success.
 */
export async function apply(
  octokit: Octokit,
  scope: OwnerScope,
  options: ApplyOptions = {},
): Promise<ApplyRunResult> {
  const {
    changes,
    blocked,
    errors,
    skipped = [],
    scanned,
  } = await plan(
    octokit,
    scope,
    { repo: options.repo, type: options.type, concurrency: options.concurrency },
    { quiet: true },
  );

  reportUnexamined(errors);
  reportSkipped(skipped);
  const unread = errors.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS;
  const leftAlone = {
    ...(errors.length === 0 ? {} : { unread: errors.length }),
    ...(skipped.length === 0 ? {} : { skipped: skipped.length }),
  };
  const nothingDone = { applied: 0, failed: 0, blocked: blocked.length, ...leftAlone };

  if (changes.length === 0) {
    const narrowed = options.repo !== undefined || options.type !== undefined;
    console.log(
      blocked.length > 0
        ? `Nothing to apply. ${blocked.length} change(s) are blocked — run 'octoform plan' to see why.`
        : errors.length > 0
          ? 'Nothing to apply to what could be examined.'
          : scanned === 0 && (narrowed || !scope.organization)
            ? 'No repositories match.'
            : 'Nothing to apply. Every matching repository already matches the configuration.',
    );
    return {
      status: worstStatus(unread, blocked.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS),
      summary: nothingDone,
    };
  }

  console.log(`${changes.length} change(s) to apply:`);
  console.log(`${riskSummary(changes)}\n`);
  for (const [repoName, group] of groupByRepo(changes)) {
    console.log(`  ${printable(repoName)}`);
    for (const change of group) console.log(`    ${formatListed(change)}`);
    console.log('');
  }
  if (blocked.length > 0) {
    console.log(
      `(${blocked.length} more are blocked and will not be attempted — see 'octoform plan')\n`,
    );
  }

  recapDestructive(changes);

  if (refuseUnauthorized(changes, options, `nothing was applied for ${printable(scope.owner)}`)) {
    return {
      status: worstStatus(unread, EXIT_BLOCKED),
      summary: { ...nothingDone, blocked: blocked.length + changes.length },
    };
  }
  if (!(await confirmChanges([{ owner: scope.owner, changes }], options))) {
    return { status: worstStatus(unread, EXIT_CHANGES_PENDING), summary: nothingDone };
  }

  console.log('');
  const results = await executeChanges(octokit, scope.owner, changes, {
    concurrency: options.concurrency,
  });
  reportOutcomes(results, (result) => result.repo ?? scope.owner);
  return {
    status: worstStatus(unread, outcomeStatus(results, blocked.length)),
    summary: { ...summarizeApply(results, blocked.length), ...leftAlone },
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
