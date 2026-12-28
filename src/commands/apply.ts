import type { Octokit } from '@octokit/rest';
import { EXIT_BLOCKED, EXIT_CHANGES_PENDING, EXIT_SUCCESS } from '../cli-exit-codes.js';
import { plan } from './plan.js';
import { stoppedRequests } from '../transports/resilience.js';
import { reportSkipped, reportUnexamined } from '../report/plan.js';
import { reportOutcomes } from '../report/outcomes.js';
import { TEXT_IO } from '../report/io.js';
import { worstStatus } from '../exit-status.js';
import { executeChanges, outcomeStatus } from './execute.js';
import { checkAvailability, reportUnavailable } from './availability.js';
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
  Io,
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
 *
 * @throws ConfigError when `options.concurrency` is not a positive integer,
 *   before anything is asked of GitHub.
 */
export async function apply(
  octokit: Octokit,
  scope: OwnerScope,
  options: ApplyOptions = {},
): Promise<ApplyRunResult> {
  return await applyOwner(octokit, scope, options, TEXT_IO);
}

/** {@link apply}, printing and asking where `io` says. */
export async function applyOwner(
  octokit: Octokit,
  scope: OwnerScope,
  options: ApplyOptions,
  io: Io,
): Promise<ApplyRunResult> {
  const {
    changes: planned,
    blocked: refusedByPlan,
    errors,
    skipped = [],
    scanned,
  } = await plan(
    octokit,
    scope,
    { repo: options.repo, type: options.type, concurrency: options.concurrency },
    { quiet: true },
  );
  /** With nothing more being sent nothing can be written, so nothing is offered. */
  const stopped = stoppedRequests(octokit);
  if (stopped) throw stopped;

  const { ready: changes, unavailable } = checkAvailability(planned);
  const blocked = [...refusedByPlan, ...unavailable];

  reportUnexamined(errors, io.say);
  reportSkipped(skipped, io.say);
  const unread = errors.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS;
  const leftAlone = {
    ...(errors.length === 0 ? {} : { unread: errors.length }),
    ...(skipped.length === 0 ? {} : { skipped: skipped.length }),
  };
  const nothingDone = { applied: 0, failed: 0, blocked: blocked.length, ...leftAlone };
  const held = { outcomes: [], blocked, errors, skipped };
  reportUnavailable(unavailable, io.say);

  if (changes.length === 0) {
    const narrowed = options.repo !== undefined || options.type !== undefined;
    io.say(
      refusedByPlan.length > 0
        ? `Nothing to apply. ${blocked.length} change(s) are blocked — run 'octoform plan' to see why.`
        : blocked.length > 0
          ? `Nothing to apply. ${blocked.length} change(s) are blocked.`
          : errors.length > 0
            ? 'Nothing to apply to what could be examined.'
            : scanned === 0 && (narrowed || !scope.organization)
              ? 'No repositories match.'
              : 'Nothing to apply. Every matching repository already matches the configuration.',
    );
    return {
      status: worstStatus(unread, blocked.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS),
      summary: nothingDone,
      ...held,
    };
  }

  io.say(`${changes.length} change(s) to apply:`);
  io.say(`${riskSummary(changes)}\n`);
  for (const [repoName, group] of groupByRepo(changes)) {
    io.say(`  ${printable(repoName)}`);
    for (const change of group) io.say(`    ${formatListed(change)}`);
    io.say('');
  }
  if (refusedByPlan.length > 0) {
    io.say(
      `(${refusedByPlan.length} more are blocked and will not be attempted — see 'octoform plan')\n`,
    );
  }

  recapDestructive(changes, io.say);

  const refused = refuseUnauthorized(changes, options, `nothing was applied for ${scope.owner}`);
  if (refused !== undefined) {
    return {
      ...held,
      refused,
      status: worstStatus(unread, EXIT_BLOCKED),
      summary: { ...nothingDone, blocked: blocked.length + changes.length },
    };
  }
  const declined = await confirmChanges([{ owner: scope.owner, changes }], options, io);
  if (declined !== undefined) {
    return {
      ...held,
      declined,
      status: worstStatus(unread, EXIT_CHANGES_PENDING),
      summary: nothingDone,
    };
  }

  io.say('');
  const results = await executeChanges(octokit, scope.owner, changes, {
    concurrency: options.concurrency,
    failed: new Set(unavailable.map(({ id }) => id)),
  });
  reportOutcomes(results, (result) => result.repo ?? scope.owner, io.say);
  return {
    ...held,
    outcomes: results,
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
