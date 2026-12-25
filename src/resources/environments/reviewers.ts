/** Turning declared reviewers into the ids GitHub takes. */

import type { Octokit } from '@octokit/rest';
import { errorStatus } from '../../transports/errors.js';
import { readFailure } from '../diagnostics.js';

/** The id of the user with this login. */
export async function resolveUser(octokit: Octokit, login: string): Promise<number> {
  try {
    const { data } = await octokit.request('GET /users/{username}', { username: login });
    return (data as { id: number }).id;
  } catch (error) {
    throw unresolved(error, login, 'there is no GitHub user by that login');
  }
}

/** The id of the organization's team with this slug. */
export async function resolveTeam(octokit: Octokit, org: string, slug: string): Promise<number> {
  try {
    const { data } = await octokit.request('GET /orgs/{org}/teams/{team_slug}', {
      org,
      team_slug: slug,
    });
    return (data as { id: number }).id;
  } catch (error) {
    throw unresolved(error, slug, 'there is no team by that slug');
  }
}

function unresolved(error: unknown, name: string, missing: string): Error {
  const status = errorStatus(error);
  return new Error(
    status === 404
      ? `cannot resolve reviewer "${name}": ${missing}`
      : `could not read reviewer "${name}": ${readFailure(error).reason}`,
    { cause: error },
  );
}
