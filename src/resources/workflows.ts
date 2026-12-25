/** What a repository's workflow files say, read before a change they would not survive. */

import type { Octokit } from '@octokit/rest';
import { errorStatus } from '../transports/errors.js';
import { decodeContent } from './reads.js';
import type { OnReadError } from '../types/index.js';

/**
 * Workflow files that mention a branch name. Used to warn before a rename,
 * since `on: push: branches: [old-name]` keeps parsing fine and simply stops
 * matching anything — a failure mode with no error message attached to it.
 */
export async function workflowsNaming(
  octokit: Octokit,
  owner: string,
  repo: string,
  branch: string,
  onError?: OnReadError,
): Promise<string[] | undefined> {
  const pattern = new RegExp(`\\b${escapeRegExp(branch)}\\b`);
  return await workflowsMatching(octokit, owner, repo, pattern, onError);
}

/**
 * Workflow files whose text matches a pattern.
 *
 * A repository's workflows are the one place octoform can see a consequence
 * that GitHub will not report: a change to repository settings can stop a
 * workflow doing its job without either of them failing. Reading them is how
 * a warning gets evidence instead of being a guess.
 *
 * `undefined` means the workflows could not be read, which is not the same as
 * there being none — a caller has to keep those apart, the same way an
 * unreadable setting is kept apart from an absent one. A repository with no
 * workflows directory answers `404`, and that genuinely is none.
 */
export async function workflowsMatching(
  octokit: Octokit,
  owner: string,
  repo: string,
  pattern: RegExp,
  onError?: OnReadError,
): Promise<string[] | undefined> {
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
      owner,
      repo,
      path: '.github/workflows',
    });
    const entries = data as Array<{ name: string; path: string; type: string }>;
    const files = entries.filter((e) => e.type === 'file' && /\.ya?ml$/.test(e.name));

    let unknown = false;
    const matching = await Promise.all(
      files.map(async (file) => {
        try {
          const res = await octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
            owner,
            repo,
            path: file.path,
          });
          return pattern.test(decodeContent(res.data)) ? file.path : undefined;
        } catch (error) {
          onError?.(error);
          unknown = true;
          return undefined;
        }
      }),
    );
    const found = matching.filter((path): path is string => path !== undefined);
    return unknown && found.length === 0 ? undefined : found;
  } catch (error) {
    if (errorStatus(error) === 404) return [];
    onError?.(error);
    return undefined;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
