/** Classic protection, rulesets and the names their bypass lists are written with. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { readProtection } from './branch-model.js';
import { readRuleset } from '../rules/rulesets.js';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { paginateAll } from '../../transports/rest.js';
import { probe } from '../reads.js';
import type { ExistingBranchProtection, ExistingRuleset, OnReadError } from '../../types/index.js';

/**
 * Classic protection on one branch.
 *
 * `null` is a branch with no protection, which GitHub answers with a 404
 * carrying the message "Branch not protected" — the same distinction
 * `detectRulesetCapability` relies on. Any other failure is `UNREADABLE`,
 * including an unexplained 404, because a branch nobody can see is not a
 * branch nobody protected. A branch that does not exist is left out of the
 * map entirely, which the planner reports separately.
 */
export async function readBranchProtection(
  octokit: Octokit,
  owner: string,
  repo: string,
  branch: string,
  onError?: OnReadError,
): Promise<ExistingBranchProtection | null | typeof UNREADABLE | undefined> {
  try {
    const { data } = await octokit.request(
      'GET /repos/{owner}/{repo}/branches/{branch}/protection',
      { owner, repo, branch },
    );
    return readProtection(data as Parameters<typeof readProtection>[0]);
  } catch (error) {
    if (errorStatus(error) !== 404) {
      onError?.(error);
      return UNREADABLE;
    }
    if (/^branch not protected$/i.test(errorMessage(error).trim())) return null;
    const exists = await probe(
      octokit,
      'GET /repos/{owner}/{repo}/branches/{branch}',
      owner,
      repo,
      { branch },
      onError,
    );
    if (exists === false) return undefined;
    onError?.(error);
    return UNREADABLE;
  }
}

/**
 * Repository rulesets, reduced to the rules octoform models. Those inherited
 * from the organization or the enterprise are left out.
 *
 * The list endpoint returns summaries with no rules in them, so each ruleset
 * has to be fetched again by id to see what it actually enforces. That is one
 * extra request per existing ruleset, which is why this only runs for a
 * repository whose policy declares at least one.
 */
export async function listRulesets(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError?: OnReadError,
): Promise<ExistingRuleset[] | undefined> {
  try {
    const summaries = (await paginateAll(octokit, 'GET /repos/{owner}/{repo}/rulesets', {
      owner,
      repo,
      includes_parents: false,
    })) as Array<{ id: number; name: string; source_type?: string }>;
    const own = summaries.filter(
      ({ source_type }) => source_type === undefined || source_type === 'Repository',
    );

    const full = await Promise.all(
      own.map(async (summary) => {
        const res = await octokit.request('GET /repos/{owner}/{repo}/rulesets/{ruleset_id}', {
          owner,
          repo,
          ruleset_id: summary.id,
        });
        return readRuleset(res.data as Parameters<typeof readRuleset>[0]);
      }),
    );
    return full;
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}
