/** Building the texts and codes of blocked and warned changes, and of failed reads. */

import {
  MissingBodyError,
  RateLimitError,
  RequestPathError,
  TokenRefusedError,
  errorStatus,
} from '../transports/errors.js';
import type {
  Blocked,
  BlockedCode,
  BlockedState,
  ReadFailure,
  Warned,
  WarnedState,
  WarningCode,
} from '../types/index.js';

/** How much of a message of GitHub a reason keeps. */
const MESSAGE_LENGTH = 200;

/** The reason of an answer that arrived without what was asked for. */
export const UNANSWERED: ReadFailure = {
  code: 'read.incomplete',
  reason: 'GitHub answered without the value',
};

export function blockedBy(blockedCode: BlockedCode, blocked: string): Blocked {
  return { blocked, blockedCode };
}

export function warnedBy(warningCode: WarningCode, warning: string): Warned {
  return { warning, warningCode };
}

/** A refusal to spread into a proposal, when there may be none. */
export function blockedIf(refusal: Blocked | undefined): BlockedState {
  return refusal ?? {};
}

/** A warning to spread into a proposal, when there may be none. */
export function warnedIf(warning: Warned | undefined): WarnedState {
  return warning ?? {};
}

/**
 * Several reasons against one change, as one. The code is that of the first one
 * that is not about a read, since that one needs action whatever the reads do.
 *
 * @returns Nothing when there is no reason.
 */
export function allOf(problems: readonly Blocked[]): Blocked | undefined {
  const [first] = problems;
  if (first === undefined) return undefined;
  const leading = problems.find((problem) => !problem.blockedCode.startsWith('read.')) ?? first;
  return blockedBy(leading.blockedCode, problems.map((problem) => problem.blocked).join('; '));
}

/**
 * Why a read failed, from what it threw. Nothing of the request is repeated:
 * only the status and GitHub's own message, or the route of a request that was
 * answered without a body or not sent.
 */
export function readFailure(error: unknown): ReadFailure {
  if (error instanceof RateLimitError) {
    return { code: 'read.rate-limited', reason: error.message };
  }
  if (error instanceof TokenRefusedError) {
    return { code: 'read.forbidden', reason: error.message };
  }
  if (error instanceof MissingBodyError || error instanceof RequestPathError) {
    return { code: 'read.failed', reason: error.message };
  }
  const status = errorStatus(error);
  if (status === undefined) return { code: 'read.failed', reason: 'the request failed' };

  const { response } = error as { response?: { data?: unknown } };
  /** A request that got no answer carries `500` and no response. */
  if (status === 500 && response === undefined) {
    return { code: 'read.failed', reason: 'GitHub could not be reached' };
  }
  const message = (response?.data as { message?: unknown } | undefined)?.message;
  const said = typeof message === 'string' ? shortened(message) : '';
  return {
    code: codeOf(status),
    reason: `GitHub answered ${status}${said === '' ? '' : ` (${said})`}`,
  };
}

function codeOf(status: number): ReadFailure['code'] {
  if (status === 401 || status === 403) return 'read.forbidden';
  if (status === 404) return 'read.not-found';
  if (status === 429) return 'read.rate-limited';
  return 'read.failed';
}

/** One line, without the query of any URL, cut to {@link MESSAGE_LENGTH}. */
export function shortened(message: string): string {
  const line = message
    .replace(/(https?:\/\/[^\s?#]*)[?#]\S*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > MESSAGE_LENGTH ? `${line.slice(0, MESSAGE_LENGTH)}...` : line;
}
