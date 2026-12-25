/** Notes a command gives about how it was invoked or configured. */

import { printable } from './report/format.js';
import { complain } from './report/io.js';
import type { LeftAloneRepository, Problem } from './types/index.js';

const LEFT_ALONE: Record<LeftAloneRepository['reason'], string> = {
  excluded: 'excluded by the configuration',
  unmanaged: 'manage: false',
  archived: 'archived',
  missing: 'no such repository',
};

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

/**
 * Say on stderr which repositories a command does not write to, and why.
 *
 * The code is that of an archived or a missing repository when that is the
 * only reason, and that of an excluded one otherwise.
 *
 * @returns The note, or nothing when no repository is left alone.
 */
export function noteLeftAlone(repos: readonly LeftAloneRepository[]): Problem | undefined {
  if (repos.length === 0) return undefined;
  const listed = (quote: (value: string) => string): string =>
    `Not written (${repos.length}): ` +
    repos.map(({ repo, reason }) => `${quote(repo)} (${LEFT_ALONE[reason]})`).join(', ');
  complain(`Note: ${listed(printable)}`);
  const only = (reason: LeftAloneRepository['reason']): boolean =>
    repos.every((entry) => entry.reason === reason);
  const code = only('archived')
    ? 'run.repository-archived'
    : only('missing')
      ? 'github.not-found'
      : 'run.repository-excluded';
  return { code, message: listed(String) };
}
