/**
 * Required status checks and the applications they are bound to.
 *
 * A policy names a check by its context alone. GitHub can also require that
 * one application reports it, and a write that leaves the binding out lets any
 * application satisfy the check.
 */

import type { StoredCheck } from '../../types/index.js';

/**
 * The stored checks that have to be remembered: all of them when any is bound
 * to an application, none otherwise.
 */
export function storedBindings(checks: readonly StoredCheck[]): StoredCheck[] {
  return checks.some((check) => check.appId !== undefined) ? [...checks] : [];
}

/** Contexts as read, naming a bound one once however many applications report it. */
export function requiredContexts(
  contexts: readonly string[],
  bindings: readonly StoredCheck[],
): string[] {
  const bound = new Set(bindings.map((check) => check.context));
  return contexts.filter((context, at) => !bound.has(context) || contexts.indexOf(context) === at);
}

/**
 * The checks to send for the required contexts: each as it is stored, as many
 * times as it is stored, and a new one bound to nothing.
 */
export function bindChecks(
  contexts: readonly string[],
  bindings: readonly StoredCheck[],
): StoredCheck[] {
  const expanded = new Set<string>();
  return contexts.flatMap((context) => {
    const held = bindings.filter((check) => check.context === context);
    if (held.length === 0) return [{ context }];
    if (expanded.has(context)) return [];
    expanded.add(context);
    return held;
  });
}
