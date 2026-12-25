/** Notes a command gives about how it was invoked or configured. */

import { complain } from './report/io.js';
import type { Problem } from './types/index.js';

/**
 * Say on stderr that the single-`owner` configuration form can be converted,
 * when that is the form in use.
 *
 * @returns The note, or nothing for the `owners` form.
 */
export function noteSingleOwnerForm(singleOwnerForm: boolean): Problem | undefined {
  if (!singleOwnerForm) return undefined;
  const message =
    'this configuration uses the single "owner" form. It keeps working; ' +
    "'octoform config migrate' converts it for a configuration that manages several accounts.";
  complain(`Note: ${message}`);
  return { code: 'config.legacy-owner', message };
}
