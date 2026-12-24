/** How the exit classes are told apart and ranked. */

import {
  EXIT_AUTH_ERROR,
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from './cli-exit-codes.js';
import { ConfigError } from './config/resolve.js';
import { errorMessage, errorStatus } from './transports/errors.js';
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
 * nothing about the token, so it is a failure.
 */
export function errorExitStatus(error: unknown): number {
  if (error instanceof AuthError) return EXIT_AUTH_ERROR;
  if (error instanceof ConfigError) return EXIT_USAGE_ERROR;
  const status = errorStatus(error);
  const refused = status === 401 || (status === 403 && !/rate limit/i.test(errorMessage(error)));
  return refused ? EXIT_AUTH_ERROR : EXIT_FAILED;
}
