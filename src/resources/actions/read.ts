/** What GitHub holds of a repository's Actions configuration. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import type { ActionsEndpoint } from './endpoints.js';
import type { OnReadError } from '../../types/index.js';

/** One object, or `UNREADABLE` when the request fails or a field it answers with is missing. */
export async function readEndpoint(
  octokit: Octokit,
  endpoint: ActionsEndpoint,
  owner: string,
  repo: string,
  onError?: OnReadError,
): Promise<Record<string, unknown> | typeof UNREADABLE> {
  try {
    const { data } = await octokit.request(`GET ${endpoint.path}`, { owner, repo });
    const held = data as Record<string, unknown>;
    return endpoint.answers.every((field) => held[field] !== undefined) ? held : UNREADABLE;
  } catch (error) {
    onError?.(error);
    return UNREADABLE;
  }
}
