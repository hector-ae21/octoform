import type { Octokit } from '@octokit/rest';
import { EXIT_BLOCKED, EXIT_FAILED, EXIT_SUCCESS } from '../cli-exit-codes.js';
import {
  applyOrganizationChanges,
  applyPropertyValues,
  applyRepoChanges,
} from '../github/apply.js';
import { separateValues } from '../core/properties.js';
import { DEFAULT_CONCURRENCY, mapWithConcurrency } from '../core/concurrency.js';
import { groupByRepo, printable } from '../report/format.js';
import type { AppliedChange, Change } from '../types/index.js';

/** Which outcome stands when a change was reported more than once. */
const SEVERITY: Readonly<Record<AppliedChange['outcome'], number>> = {
  applied: 0,
  blocked: 1,
  failed: 2,
};

/**
 * Carry out every planned change of one owner.
 *
 * The organisation goes first: its base permission is a floor under every
 * repository, so lowering it before the per-repository grants run means the
 * run never briefly grants more than the policy asks for. Property values that
 * can share a request go next, because a value decides which organisation
 * rules govern a repository, and the repositories follow.
 *
 * Never rejects on a failed request: every planned change id ends with exactly
 * one outcome, `failed` when its stage raised or reported nothing for it.
 *
 * @param octokit - Authenticated client.
 * @param owner - The account the changes belong to.
 * @param changes - The unblocked changes of a plan.
 * @param options - How many repositories to apply to at once.
 */
export async function executeChanges(
  octokit: Octokit,
  owner: string,
  changes: Change[],
  options: { concurrency?: number } = {},
): Promise<AppliedChange[]> {
  const organization = changes.filter((change) => change.repo === undefined);
  const organizationResults = await attemptStage(organization, () =>
    applyOrganizationChanges(octokit, owner, organization),
  );

  const { shared, sequential } = separateValues(
    changes.filter((change) => change.repo !== undefined),
  );
  const valueResults = await attemptStage(shared, () =>
    applyPropertyValues(octokit, owner, shared),
  );

  const repositoryResults = await mapWithConcurrency(
    groupByRepo(sequential),
    options.concurrency ?? DEFAULT_CONCURRENCY,
    ([repo, group]) => attemptStage(group, () => applyRepoChanges(octokit, owner, repo, group)),
  );

  return oneOutcomeEach(changes, [
    ...organizationResults,
    ...valueResults,
    ...repositoryResults.flat(),
  ]);
}

async function attemptStage(
  changes: Change[],
  run: () => Promise<AppliedChange[]>,
): Promise<AppliedChange[]> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return changes.map((change) => ({ ...change, outcome: 'failed', error: message }));
  }
}

function oneOutcomeEach(planned: Change[], reported: AppliedChange[]): AppliedChange[] {
  const ids = new Set(planned.map((change) => change.id));
  const outcomes = new Map<string, AppliedChange>();
  for (const result of reported) {
    const held = outcomes.get(result.id);
    if (!ids.has(result.id) || (held && SEVERITY[held.outcome] >= SEVERITY[result.outcome])) {
      continue;
    }
    outcomes.set(result.id, result);
  }
  for (const change of planned) {
    if (outcomes.has(change.id)) continue;
    outcomes.set(change.id, {
      ...change,
      outcome: 'failed',
      error: 'no outcome was reported for this change, so it cannot be assumed to have happened',
    });
  }
  return [...outcomes.values()];
}

/**
 * Print what happened to each change, then one line that sums the run up.
 * "All changes applied." appears only when every one of them was.
 *
 * @param results - One outcome per planned change.
 * @param label - How to name where a change belongs.
 */
export function reportOutcomes(
  results: readonly AppliedChange[],
  label: (result: AppliedChange) => string,
): void {
  for (const result of results) {
    const outcome =
      result.outcome === 'applied'
        ? 'done'
        : `${result.outcome.toUpperCase()} — ${printable(result.error ?? '')}`;
    console.log(`  ${printable(label(result))}  ${result.key}: ${outcome}`);
  }

  const failed = results.filter((result) => result.outcome === 'failed').length;
  const unattempted = results.filter((result) => result.outcome === 'blocked').length;
  const note = [
    failed > 0 ? `${failed} change(s) failed` : undefined,
    unattempted > 0
      ? `${unattempted} were not attempted because something they depend on failed`
      : undefined,
  ].filter(Boolean);
  console.log('');
  console.log(note.length === 0 ? 'All changes applied.' : `${note.join(', and ')} — see above.`);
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
