/** Types describing what `apply` accepts and what it produces. */

import type { ApplyOutput, Io, OwnerEntry, Problem } from './output.js';
import type { PlanError, SkippedRepository } from './plan.js';
import type { Change } from './repository.js';

/** Repository selection and confirmation controls for {@link apply}. */
export interface ApplyOptions {
  repo?: string;
  type?: string;
  /** Skip the confirmation prompt. Does not authorize destructive changes. */
  yes?: boolean;
  /**
   * Authorize destructive changes. With `yes`, without it nothing is applied
   * for an owner that has one. Without `yes`, the question is y/N instead of
   * asking for the owner login.
   */
  allowDestructive?: boolean;
  /** Repositories applied to at once. Defaults to the documented concurrency default. */
  concurrency?: number;
}

/** How a set of changes is allowed to go ahead. */
export type ConfirmationOptions = Pick<ApplyOptions, 'yes' | 'allowDestructive'>;

/** The changes about to be applied to one owner. */
export interface OwnerChanges {
  owner: string;
  changes: readonly Change[];
}

/** How a question was answered. `unanswered` means the input ended first. */
export type Answer = 'yes' | 'no' | 'unanswered';

/** The outcome of carrying out one change against the GitHub API. */
export interface AppliedChange extends Change {
  /**
   * `blocked` means the change was never attempted, because an operation it
   * depends on failed in this same run. Kept distinct from `failed`: nothing
   * was sent, so nothing is half-done, and the run reports the blocked class
   * rather than the failed one.
   */
  outcome: 'applied' | 'failed' | 'blocked';
  /**
   * The failure, or the reason nothing was attempted. A `blocked` outcome
   * carries a {@link Change.blockedCode} for it.
   */
  error?: string;
}

/** Stable, machine-readable counts for one owner's apply, or a run's total. */
export interface ApplySummary {
  applied: number;
  failed: number;
  /** Blocked before anything was sent; never attempted. */
  blocked: number;
  /** Repositories planning could not examine. Absent when none. */
  unread?: number;
  /** Repositories skipped by design. Absent when none. */
  skipped?: number;
}

/** What {@link apply} reports for one owner. */
export interface ApplyRunResult {
  status: number;
  summary: ApplySummary;
  /** What became of each change that was attempted. */
  outcomes: AppliedChange[];
  /** What planning refused to hand over, and what lacks the value it sends. */
  blocked: Change[];
  /** Repositories planning could not examine. */
  errors: PlanError[];
  /** Repositories skipped by design. */
  skipped: SkippedRepository[];
  /** What was said when the operator did not agree to apply. */
  declined?: string;
  /** Why nothing was applied for lack of `allowDestructive`. */
  refused?: string;
}

/** How `applySavedPlan` applies a saved plan. */
export interface ApplySavedPlanOptions {
  /**
   * Skip the confirmation prompt. Does not authorize destructive changes.
   * Without it and without `io`, nothing is applied.
   */
  yes: boolean;
  /**
   * Authorize destructive changes. With `yes`, without it nothing in the file
   * is applied when any owner has one.
   */
  allowDestructive?: boolean;
  /** Repositories read or applied to at once. */
  concurrency?: number;
  /** A plan made with any other configuration file is refused. */
  configPath?: string;
  /**
   * Where the listing, the refusals and the question go. When absent nothing
   * is printed and nothing is read from standard input.
   */
  io?: Io;
}

/** How a saved plan's run ended: by owner, or for the file as a whole. */
export interface ApplySavedPlanResult {
  /** The exit code `apply --plan` ends with. */
  status: number;
  /** Empty when the file as a whole was refused. */
  owners: Array<OwnerEntry<ApplyOutput>>;
  /** Why the file as a whole was refused. */
  error?: Problem;
}
