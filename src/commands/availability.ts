/** Which changes can get the value they send. */

import { unavailableReason } from '../resources/secrets.js';
import { blockedBy } from '../resources/diagnostics.js';
import { formatChange, printable } from '../report/format.js';
import { readSecret } from '../secrets/environment.js';
import { placeOf } from './confirmation.js';
import type { Change, Io } from '../types/index.js';

/**
 * Split the changes into those that can be attempted and those whose
 * {@link Change.valueFrom} variable is missing or empty, which come back
 * blocked.
 *
 * @param changes - The unblocked changes of a plan.
 */
export function checkAvailability(changes: readonly Change[]): {
  ready: Change[];
  unavailable: Change[];
} {
  const ready: Change[] = [];
  const unavailable: Change[] = [];
  for (const change of changes) {
    const source = change.valueFrom;
    if (source === undefined || readSecret(source) !== undefined) {
      ready.push(change);
      continue;
    }
    const { payload: _, ...rest } = change;
    unavailable.push({
      ...rest,
      ...blockedBy('secret.unavailable', unavailableReason(source)),
    });
  }
  return { ready, unavailable };
}

/** Name each change that lacks its value, and why, when there is any. */
export function reportUnavailable(unavailable: readonly Change[], say: Io['say']): void {
  if (unavailable.length === 0) return;
  say(`${unavailable.length} change(s) lack the value they send:`);
  for (const change of unavailable) {
    say(`  ${printable(placeOf(change))}  ${formatChange(change)}`);
  }
  say('');
}
