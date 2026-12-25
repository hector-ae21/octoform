/** The text form of what became of each change. */

import { printable } from './format.js';
import type { AppliedChange, Io } from '../types/index.js';

/**
 * Print what happened to each change, then one line that sums the run up.
 * "All changes applied." appears only when every one of them was.
 *
 * @param results - One outcome per planned change.
 * @param label - How to name where a change belongs.
 * @param say - Where to print.
 */
export function reportOutcomes(
  results: readonly AppliedChange[],
  label: (result: AppliedChange) => string,
  say: Io['say'],
): void {
  for (const result of results) {
    const outcome =
      result.outcome === 'applied'
        ? 'done'
        : `${result.outcome.toUpperCase()} — ${printable(result.error ?? '')}`;
    say(`  ${printable(label(result))}  ${printable(result.key)}: ${outcome}`);
  }

  const failed = results.filter((result) => result.outcome === 'failed').length;
  const unattempted = results.filter((result) => result.outcome === 'blocked').length;
  const note = [
    failed > 0 ? `${failed} change(s) failed` : undefined,
    unattempted > 0
      ? `${unattempted} were not attempted because something they depend on failed`
      : undefined,
  ].filter(Boolean);
  say('');
  say(note.length === 0 ? 'All changes applied.' : `${note.join(', and ')} — see above.`);
}
