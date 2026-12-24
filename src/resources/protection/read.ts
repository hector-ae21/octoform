/** Classic protection, rulesets and the names their bypass lists are written with. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { readProtection } from '../../core/branch-protection.js';
import { identityKey } from '../../core/identity.js';
import { readRuleset } from '../../core/rulesets.js';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { paginateAll } from '../../transports/rest.js';
import { probe } from '../reads.js';
import type {
  ExistingBranchProtection,
  ExistingRuleset,
  Resolution,
  Resolvable,
} from '../../types/index.js';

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
): Promise<ExistingBranchProtection | null | typeof UNREADABLE | undefined> {
  try {
    const { data } = await octokit.request(
      'GET /repos/{owner}/{repo}/branches/{branch}/protection',
      { owner, repo, branch },
    );
    return readProtection(data as Parameters<typeof readProtection>[0]);
  } catch (error) {
    if (errorStatus(error) !== 404) return UNREADABLE;
    if (/^branch not protected$/i.test(errorMessage(error).trim())) return null;
    return (await probe(octokit, 'GET /repos/{owner}/{repo}/branches/{branch}', owner, repo, {
      branch,
    })) === false
      ? undefined
      : UNREADABLE;
  }
}

/**
 * Repository rulesets, reduced to the rules octoform models.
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
): Promise<ExistingRuleset[] | undefined> {
  try {
    const summaries = (await paginateAll(octokit, 'GET /repos/{owner}/{repo}/rulesets', {
      owner,
      repo,
    })) as Array<{ id: number; name: string }>;

    const full = await Promise.all(
      summaries.map(async (summary) => {
        const res = await octokit.request('GET /repos/{owner}/{repo}/rulesets/{ruleset_id}', {
          owner,
          repo,
          ruleset_id: summary.id,
        });
        return readRuleset(res.data as Parameters<typeof readRuleset>[0]);
      }),
    );
    return full;
  } catch {
    return undefined;
  }
}

/**
 * Look up every name a ruleset policy has to send as a number.
 *
 * Done while reading so that a name nobody can find is a blocked line in the
 * plan rather than an exception raised mid-apply, and so that a team named by
 * three rulesets costs one request rather than three.
 *
 * The three answers stay apart on purpose: an id, `null` for a name GitHub
 * does not know, and `UNREADABLE` for a lookup that failed. Reading the last
 * as the middle one would report a perfectly good team as nonexistent because
 * a request timed out.
 */
export async function resolveIdentities(
  octokit: Octokit,
  owner: string,
  names: readonly Resolvable[],
): Promise<Resolution> {
  const entries = await Promise.all(
    names.map(
      async (resolvable) =>
        [identityKey(resolvable), await lookupIdentity(octokit, owner, resolvable)] as const,
    ),
  );
  return new Map(entries);
}

async function lookupIdentity(
  octokit: Octokit,
  owner: string,
  resolvable: Resolvable,
): Promise<number | null | typeof UNREADABLE> {
  const [route, parameters] = identityRequest(owner, resolvable);
  try {
    const { data } = await octokit.request(route, parameters);
    const id = (data as { id?: unknown }).id;
    return typeof id === 'number' ? id : UNREADABLE;
  } catch (error) {
    return errorStatus(error) === 404 ? null : UNREADABLE;
  }
}

function identityRequest(owner: string, resolvable: Resolvable): [string, Record<string, string>] {
  switch (resolvable.kind) {
    case 'user':
      return ['GET /users/{username}', { username: resolvable.name }];
    case 'team':
      return ['GET /orgs/{org}/teams/{team_slug}', { org: owner, team_slug: resolvable.name }];
    case 'app':
      return ['GET /apps/{app_slug}', { app_slug: resolvable.name }];
    case 'repository': {
      const [repoOwner = owner, repoName = resolvable.name] = resolvable.name.split('/');
      return ['GET /repos/{owner}/{repo}', { owner: repoOwner, repo: repoName }];
    }
  }
}
