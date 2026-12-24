/** What GitHub holds of a repository's Actions configuration. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { paginateAll } from '../../transports/rest.js';
import { VARIABLES_PATH } from './endpoints.js';
import type { ActionsEndpoint } from './endpoints.js';
import type { ExistingVariable } from '../../types/index.js';

/** One object, or `UNREADABLE` when the request fails or a field it answers with is missing. */
export async function readEndpoint(
  octokit: Octokit,
  endpoint: ActionsEndpoint,
  owner: string,
  repo: string,
): Promise<Record<string, unknown> | typeof UNREADABLE> {
  try {
    const { data } = await octokit.request(`GET ${endpoint.path}`, { owner, repo });
    const held = data as Record<string, unknown>;
    return endpoint.answers.every((field) => held[field] !== undefined) ? held : UNREADABLE;
  } catch {
    return UNREADABLE;
  }
}

/** Every variable of a repository. */
export async function readVariables(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<ExistingVariable[] | typeof UNREADABLE> {
  try {
    const listed = (await paginateAll(octokit, `GET ${VARIABLES_PATH}`, {
      owner,
      repo,
      per_page: 30,
    })) as ExistingVariable[];
    return listed.map(({ name, value }) => ({ name, value }));
  } catch {
    return UNREADABLE;
  }
}
