/** Running one command against every selected owner. */

import { complain } from '../report/io.js';
import { EXIT_AUTH_ERROR, EXIT_FAILED, EXIT_SUCCESS, EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { errorCode, errorExitStatus, printedMessage, worstStatus } from '../exit-status.js';
import { preflight } from './selection.js';
import { refusedToken } from '../transports/resilience.js';
import type {
  CliArguments,
  CommandOutcome,
  OwnerScope,
  Problem,
  Selection,
} from '../types/index.js';
import type { Octokit } from '@octokit/rest';
import type { Run } from './run.js';

/**
 * Run one command against every selected owner, in the order the
 * configuration named them.
 *
 * Owners are headed only when there is more than one, so a single-owner file
 * still produces the output it always has. An empty selection is reported as
 * such rather than silently doing nothing.
 *
 * A failure inside one owner never stops another: by default this continues
 * to the rest of the selection and reports every owner's outcome, isolated
 * from the others, at the end. `--fail-fast` stops after the first owner that
 * fails or is refused, and names the ones not run. Either way, the most severe
 * status among the owners actually run wins.
 */
export async function forEachOwner(
  report: Run,
  octokit: Octokit,
  selection: Selection,
  args: CliArguments,
  run: (scope: OwnerScope) => Promise<CommandOutcome>,
): Promise<number> {
  if (selection.owners.length === 0) {
    const message = 'No owner matches the current selection. Nothing was done.';
    complain(message);
    report.fail('config.unknown-selection', message);
    return EXIT_USAGE_ERROR;
  }

  const notes = await preflight(octokit, selection.owners, args.strict);
  const heading = selection.owners.length > 1;
  const { say } = report.io;
  let status = EXIT_SUCCESS;
  const totals: Record<string, number> = {};
  const entries = (report.owners ??= []);
  let ownerFailures = 0;

  for (const [index, scope] of selection.owners.entries()) {
    if (heading) {
      if (index > 0) say('');
      say(`=== ${scope.owner} ===\n`);
    }
    for (const note of notes.get(scope.owner) ?? []) {
      say(`Note: ${note}`);
      report.warn({ code: 'config.not-applicable', message: note }, scope.owner);
    }
    if (notes.get(scope.owner)?.length) say('');

    let ownerStatus: number;
    try {
      const outcome = await run(scope);
      ownerStatus = outcome.status;
      const error = withRefusal(octokit, outcome);
      entries.push({
        owner: scope.owner,
        exitCode: outcome.status,
        ...(outcome.result === undefined ? {} : { result: outcome.result }),
        ...(error === undefined ? {} : { error }),
      });
      if (outcome.summary) mergeInto(totals, outcome.summary);
    } catch (error) {
      ownerFailures++;
      ownerStatus = errorExitStatus(error);
      const message = error instanceof Error ? error.message : String(error);
      entries.push({
        owner: scope.owner,
        exitCode: ownerStatus,
        error: { code: errorCode(error), message },
      });
      complain(`  ${scope.owner}: FAILED — ${printedMessage(error)}`);
    }
    status = worstStatus(status, ownerStatus);

    if (!args.failFast || (ownerStatus !== EXIT_FAILED && ownerStatus !== EXIT_AUTH_ERROR)) {
      continue;
    }
    const rest = selection.owners.slice(index + 1).map((left) => left.owner);
    if (rest.length > 0) complain(`Not run because of --fail-fast: ${rest.join(', ')}.`);
    entries.push(
      ...rest.map((owner) => ({
        owner,
        error: { code: 'run.not-attempted' as const, message: 'not run because of --fail-fast' },
      })),
    );
    break;
  }

  if (heading) printTotals(totals, ownerFailures, say);
  return status;
}

/**
 * The error of an owner's run. When the run did not succeed because GitHub
 * stopped accepting the token, it says so, before whatever the command said.
 */
function withRefusal(octokit: Octokit, { status, error }: CommandOutcome): Problem | undefined {
  const refusal = status === EXIT_SUCCESS ? undefined : refusedToken(octokit);
  if (!refusal) return error;
  const said = error === undefined ? '' : ` ${error.message}`;
  return { code: refusal.code, message: `${refusal.message}${said}` };
}

function mergeInto(totals: Record<string, number>, summary: Record<string, number>): void {
  for (const [key, value] of Object.entries(summary)) {
    totals[key] = (totals[key] ?? 0) + value;
  }
}

/**
 * The buckets are exclusive so they sum to what was scanned, which means a
 * repository that both changed and was blocked is counted as changed. Left
 * there, the total would understate how much of the run cannot be applied, so
 * the wider count is reported alongside it rather than folded into it.
 */
function printTotals(
  totals: Record<string, number>,
  ownerFailures: number,
  say: (line: string) => void,
): void {
  const { blockedRepositories, ...buckets } = totals;
  const parts = Object.entries(buckets).map(([key, value]) => `${key}: ${value}`);
  if (ownerFailures > 0) parts.push(`owners unreachable: ${ownerFailures}`);
  if (parts.length === 0) return;
  say(`\nTotal — ${parts.join(', ')}`);
  const alsoChanged = (blockedRepositories ?? 0) - (buckets.blocked ?? 0);
  if (alsoChanged > 0) {
    say(
      `${blockedRepositories} repositories carry blocked work; ${alsoChanged} of them are ` +
        'counted above as changed because they also have changes to apply.',
    );
  }
}
