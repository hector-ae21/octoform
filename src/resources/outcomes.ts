/** How the result of a write is turned into one outcome for each change. */

import { redact } from '../secrets/redaction.js';
import type { AppliedChange, Change, ChangeOutcome } from '../types/index.js';

/** Which outcome stands when a change was reported more than once. */
const SEVERITY: Readonly<Record<AppliedChange['outcome'], number>> = {
  applied: 0,
  blocked: 1,
  failed: 2,
};

/** Send one change and report what became of it. */
export async function attempt(
  change: Change,
  call: () => Promise<unknown>,
): Promise<AppliedChange & { outcome: 'applied' | 'failed' }> {
  try {
    await call();
    return { ...change, outcome: 'applied' };
  } catch (error) {
    return { ...change, outcome: 'failed', error: describeError(error) };
  }
}

/** A failed request in one line, led by its status when it has one. */
export function describeError(error: unknown): string {
  const status = (error as { status?: number }).status;
  const message = error instanceof Error ? error.message : String(error);
  return redact(status ? `${status}: ${message}` : message);
}

/**
 * Exactly one outcome for every change that was handed over.
 *
 * A report about a change that was not handed over is dropped, the most severe
 * report of a change stands, and a change nobody reported on has failed.
 *
 * @param planned - The changes that were handed over.
 * @param reported - What came back, in any number.
 */
export function oneOutcomeEach(
  planned: readonly Change[],
  reported: ReadonlyArray<ChangeOutcome | AppliedChange>,
): AppliedChange[] {
  const changes = new Map(planned.map((change) => [change.id, change]));
  const outcomes = new Map<string, ChangeOutcome | AppliedChange>();
  for (const result of reported) {
    const held = outcomes.get(result.id);
    if (!changes.has(result.id) || (held && SEVERITY[held.outcome] >= SEVERITY[result.outcome])) {
      continue;
    }
    outcomes.set(result.id, result);
  }
  for (const change of planned) {
    if (outcomes.has(change.id)) continue;
    outcomes.set(change.id, {
      id: change.id,
      outcome: 'failed',
      error: 'no outcome was reported for this change, so it cannot be assumed to have happened',
    });
  }
  return [...outcomes.values()].map((result) => ({
    ...(changes.get(result.id) as Change),
    outcome: result.outcome,
    ...(result.error === undefined ? {} : { error: result.error }),
    ...('blockedCode' in result && result.outcome === 'blocked'
      ? { blockedCode: result.blockedCode }
      : {}),
  }));
}
