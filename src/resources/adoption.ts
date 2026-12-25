/** What the families share when they read back what GitHub holds as configuration. */

import { UNANSWERED, readFailure } from './diagnostics.js';
import { StoppedError } from '../transports/errors.js';
import type { OnReadError, Omission } from '../types/index.js';

/** Why a family that could not be read is left out. */
export function unreadOmission(family: string, error?: unknown): Omission {
  const { reason } = error === undefined || error === UNANSWERED ? UNANSWERED : readFailure(error);
  return { family, reason: `could not be read: ${reason}` };
}

/** Record a failed read of a family as an omission. */
export function omitting(omitted: Omission[], family: string): OnReadError {
  return (error) => {
    if (error instanceof StoppedError) throw error;
    omitted.push(unreadOmission(family, error));
  };
}

/** The entries of a record that hold something, in the order of their names. */
export function sortedEntries<Value>(
  held: Readonly<Record<string, Value>>,
): Array<[string, Value]> {
  return Object.entries(held).sort(([a], [b]) => a.localeCompare(b));
}

/** A copy without the members that are undefined, null, empty text or empty lists. */
export function stated<Value extends object>(value: Value): Partial<Value> {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, held]) =>
        held !== undefined &&
        held !== null &&
        held !== '' &&
        !(Array.isArray(held) && held.length === 0),
    ),
  ) as Partial<Value>;
}
