/** What became of the changes of a request GitHub did not take. */

import { errorMessage, errorStatus } from '../transports/errors.js';
import { describeError } from './outcomes.js';
import { SecretUnavailable } from './secrets.js';
import type { BlockedCode, UnattributedOutcome } from '../types/index.js';

const unavailable = (error: unknown): UnattributedOutcome => ({
  outcome: 'blocked',
  error: describeError(error),
  blockedCode: 'secret.unavailable',
});

const refused = (who: string, code: BlockedCode, error: unknown): UnattributedOutcome => ({
  outcome: 'blocked',
  error: `GitHub does not let this ${who} set it: ${describeError(error)}`,
  blockedCode: code,
});

const failed = (error: unknown): UnattributedOutcome => ({
  outcome: 'failed',
  error: describeError(error),
});

/** A security product the repository does not have is refused and says so. */
export function productRefusal(error: unknown): UnattributedOutcome | undefined {
  const named = /advanced security|code security|secret protection|upgrade|billing/i;
  return errorStatus(error) === 403 && named.test(errorMessage(error))
    ? refused('repository', 'unsupported.plan', error)
    : undefined;
}

/** Whether an organization setting turns deploy keys off for the repository. */
export function deployKeysDisabled(error: unknown): boolean {
  return (
    errorStatus(error) === 422 &&
    /deploy keys are disabled for this repository/i.test(errorMessage(error))
  );
}

/** A setting an organization or enterprise fixes is refused with a conflict or says so. */
export function unmadeInRepository(error: unknown): UnattributedOutcome {
  if (error instanceof SecretUnavailable) return unavailable(error);
  const status = errorStatus(error);
  return deployKeysDisabled(error) ||
    status === 409 ||
    (status === 403 && /organization|enterprise/i.test(errorMessage(error)))
    ? refused('repository', 'unsupported.enforced', error)
    : failed(error);
}

/** A setting an enterprise fixes, or a plan does not include, is refused and says so. */
export function unmadeInOrganization(error: unknown): UnattributedOutcome {
  if (error instanceof SecretUnavailable) return unavailable(error);
  const status = errorStatus(error);
  const message = errorMessage(error);
  const planned = /plan\b|upgrade/i.test(message);
  return status === 409 || (status === 403 && (planned || /enterprise/i.test(message)))
    ? refused('organization', planned ? 'unsupported.plan' : 'unsupported.enforced', error)
    : failed(error);
}
