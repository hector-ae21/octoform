/** What became of the changes of a request GitHub did not take. */

import { errorMessage, errorStatus } from '../transports/errors.js';
import { describeError } from './outcomes.js';
import { SecretUnavailable } from './secrets.js';
import type { BlockedCode, ChangeOutcome } from '../types/index.js';

/** An outcome still to be given the id of its change. */
type Unmade = ChangeOutcome extends infer Outcome
  ? Outcome extends unknown
    ? Omit<Outcome, 'id'>
    : never
  : never;

const unavailable = (error: unknown): Unmade => ({
  outcome: 'blocked',
  error: describeError(error),
  blockedCode: 'secret.unavailable',
});

const refused = (who: string, code: BlockedCode, error: unknown): Unmade => ({
  outcome: 'blocked',
  error: `GitHub does not let this ${who} set it: ${describeError(error)}`,
  blockedCode: code,
});

const failed = (error: unknown): Unmade => ({ outcome: 'failed', error: describeError(error) });

/** A setting an organization or enterprise fixes is refused with a conflict or says so. */
export function unmadeInRepository(error: unknown): Unmade {
  if (error instanceof SecretUnavailable) return unavailable(error);
  const status = errorStatus(error);
  return status === 409 || (status === 403 && /organization|enterprise/i.test(errorMessage(error)))
    ? refused('repository', 'unsupported.enforced', error)
    : failed(error);
}

/** A setting an enterprise fixes, or a plan does not include, is refused and says so. */
export function unmadeInOrganization(error: unknown): Unmade {
  if (error instanceof SecretUnavailable) return unavailable(error);
  const status = errorStatus(error);
  const message = errorMessage(error);
  const planned = /plan\b|upgrade/i.test(message);
  return status === 409 || (status === 403 && (planned || /enterprise/i.test(message)))
    ? refused('organization', planned ? 'unsupported.plan' : 'unsupported.enforced', error)
    : failed(error);
}
