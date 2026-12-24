/** Turning declared reviewers into the ids GitHub takes. */

import type { Octokit } from '@octokit/rest';
import { errorStatus } from '../../transports/errors.js';

/**
 * The environments endpoint identifies reviewers by numeric id, while a
 * configuration file sensibly names them by login. A login that does not
 * resolve fails the whole change rather than quietly creating an environment
 * with fewer reviewers than were asked for.
 */
export async function resolveReviewers(
  octokit: Octokit,
  logins: string[],
): Promise<Array<{ type: 'User'; id: number }>> {
  const resolved: Array<{ type: 'User'; id: number }> = [];
  for (const login of logins) {
    try {
      const { data } = await octokit.request('GET /users/{username}', { username: login });
      resolved.push({ type: 'User', id: (data as { id: number }).id });
    } catch (error) {
      const status = errorStatus(error);
      throw new Error(
        status === 404
          ? `cannot resolve reviewer "${login}": there is no GitHub user by that login`
          : `could not read reviewer "${login}"${status ? ` (status ${status})` : ''}`,
        { cause: error },
      );
    }
  }
  return resolved;
}
