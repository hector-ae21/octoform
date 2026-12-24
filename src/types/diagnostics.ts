/** Why a change is blocked or carries a warning, and why something could not be read. */

import type { BLOCKED_CODES, WARNING_CODES } from '../cli-contract.js';

/** One of the codes of {@link BLOCKED_CODES}. */
export type BlockedCode = keyof typeof BLOCKED_CODES;

/** One of the codes of {@link WARNING_CODES}. */
export type WarningCode = keyof typeof WARNING_CODES;

/** A code about something that could not be read. */
export type ReadCode = Extract<BlockedCode, `read.${string}`>;

/** Why a change cannot be applied: the text for people and its code. */
export interface Blocked {
  blocked: string;
  blockedCode: BlockedCode;
}

/** A consequence of a change that will be applied: the text for people and its code. */
export interface Warned {
  warning: string;
  warningCode: WarningCode;
}

/** A proposal is blocked with both a text and a code, or with neither. */
export type BlockedState = Blocked | { blocked?: never; blockedCode?: never };

/** A proposal carries a warning with both a text and a code, or with neither. */
export type WarnedState = Warned | { warning?: never; warningCode?: never };

/** Why one read failed. */
export interface ReadFailure {
  code: ReadCode;
  /** In plain words, to end the text of what it blocks or warns about. */
  reason: string;
}

/** Why reads failed, by the plan key, or key prefix ending with `.`, they were made for. */
export type ReadFailures = Record<string, ReadFailure>;

/** Told what a read failed with, before the read answers that there is nothing to compare. */
export type OnReadError = (error: unknown) => void;
