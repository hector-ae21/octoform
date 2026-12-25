/** How the exit classes are told apart and ranked. */

import { asShown, printable } from './report/format.js';
import {
  EXIT_AUTH_ERROR,
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from './cli-exit-codes.js';
import { ConfigError } from './config/resolve.js';
import {
  StoppedError,
  TokenRefusedError,
  errorMessage,
  errorStatus,
  isUserlessTokenRefusal,
} from './transports/errors.js';
import type { ErrorCode } from './types/index.js';
import { AuthError } from './transports/rest.js';

/**
 * From least to most severe. A failure is never hidden by anything else, a
 * refused token or a request that could not be understood says more than a
 * blocked operation, and that says more than pending changes.
 */
const ASCENDING: readonly number[] = [
  EXIT_SUCCESS,
  EXIT_CHANGES_PENDING,
  EXIT_BLOCKED,
  EXIT_USAGE_ERROR,
  EXIT_AUTH_ERROR,
  EXIT_FAILED,
];

/** The most severe of several exit statuses, `0` when there are none. */
export function worstStatus(...statuses: number[]): number {
  return statuses.reduce(
    (worst, status) => (ASCENDING.indexOf(status) > ASCENDING.indexOf(worst) ? status : worst),
    EXIT_SUCCESS,
  );
}

/**
 * The exit class of something thrown. A `403` for an exhausted rate limit says
 * nothing about the token, so it is a failure. So is a token that stopped being
 * accepted after something had been sent to be written.
 */
export function errorExitStatus(error: unknown): number {
  if (error instanceof AuthError) return EXIT_AUTH_ERROR;
  if (error instanceof ConfigError) return EXIT_USAGE_ERROR;
  if (error instanceof TokenRefusedError && error.wrote) return EXIT_FAILED;
  const status = errorStatus(error);
  const refused = status === 401 || (status === 403 && !/rate limit/i.test(errorMessage(error)));
  return refused ? EXIT_AUTH_ERROR : EXIT_FAILED;
}

/** The code of something thrown, taken from its class or its HTTP status. */
export function errorCode(error: unknown): ErrorCode {
  if (error instanceof ConfigError || error instanceof AuthError) return error.code;
  if (error instanceof StoppedError) return error.code;
  const status = errorStatus(error);
  if (status === undefined) return 'run.unexpected';
  if (isUserlessTokenRefusal(error)) return 'auth.no-user';
  if (errorExitStatus(error) === EXIT_AUTH_ERROR) return 'auth.rejected';
  if (status === 403 || status === 429) return 'github.rate-limit';
  if (status === 404) return 'github.not-found';
  return status >= 500 ? 'github.unavailable' : 'github.error';
}

/**
 * The message of an error as it is printed. A configuration message keeps its
 * own line breaks and escapes those of the values in it. Any other message is
 * one line.
 */
export function printedMessage(error: unknown): string {
  if (error instanceof ConfigError) return asShown(error.marked);
  return printable(error instanceof Error ? error.message : String(error));
}
