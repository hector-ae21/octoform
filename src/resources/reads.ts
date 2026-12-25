/** Reads that several resource families make the same way. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { errorStatus } from '../transports/errors.js';
import type { OnReadError } from '../types/index.js';

/**
 * Endpoints that answer with a bare 204/404 rather than a body. `UNREADABLE`
 * means the answer could not be read at all, which is different from "off"
 * and must not be planned as a change.
 */
export async function probe(
  octokit: Octokit,
  route: string,
  owner: string,
  repo: string,
  extra: Record<string, string> = {},
  onError?: OnReadError,
): Promise<boolean | typeof UNREADABLE> {
  try {
    await octokit.request(route, { owner, repo, ...extra });
    return true;
  } catch (error) {
    const status = errorStatus(error);
    if (status === 404) return false;
    onError?.(error);
    return UNREADABLE;
  }
}

/**
 * The text of a `contents` response.
 *
 * @throws Error for a directory, or an answer that carries no content, as for
 *   a file too large for the endpoint.
 */
export function decodeContent(data: unknown): string {
  if (Array.isArray(data)) throw new Error('it is a directory');
  const { content, encoding } = data as { content?: unknown; encoding?: string };
  if (typeof content !== 'string' || encoding === 'none') {
    throw new Error('GitHub did not return its content');
  }
  return Buffer.from(content, 'base64').toString('utf8');
}
