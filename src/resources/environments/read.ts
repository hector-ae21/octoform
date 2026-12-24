/** Environments as GitHub answers them, reduced to what octoform compares. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { paginateAll } from '../../transports/rest.js';
import type { EnvironmentProtection, ExistingEnvironment } from '../../types/index.js';

interface RawEnvironment {
  name: string;
  protection_rules?: Array<{
    type: string;
    wait_timer?: number;
    prevent_self_review?: boolean;
    reviewers?: Array<{ type: string; reviewer?: { login?: string } }>;
  }>;
  deployment_branch_policy?: EnvironmentProtection['deployment_branch_policy'];
}

export async function listEnvironments(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<ExistingEnvironment[] | undefined> {
  try {
    const list = (await paginateAll(octokit, 'GET /repos/{owner}/{repo}/environments', {
      owner,
      repo,
    })) as RawEnvironment[];
    return list.map((e) => ({
      name: e.name,
      reviewers: reviewerLogins(e),
      protection: environmentProtection(e),
    }));
  } catch {
    return undefined;
  }
}

/**
 * Only `User`-type required reviewers, by login. `Team` reviewers exist on
 * the same GitHub feature but are not modeled here: `apply`'s
 * `resolveReviewers` only ever resolves a declared reviewer to a user id, so
 * a team it did not create can be neither compared against nor written by
 * it. Their presence turns the whole field `UNREADABLE` instead of silently
 * reporting "no reviewers" — see the type's own doc comment for why.
 */
function reviewerLogins(environment: RawEnvironment): string[] | typeof UNREADABLE {
  if (!environment.protection_rules) return UNREADABLE;
  const rule = environment.protection_rules.find((r) => r.type === 'required_reviewers');
  const reviewers = rule?.reviewers ?? [];
  if (reviewers.some((r) => r.type !== 'User')) return UNREADABLE;
  return reviewers.map((r) => r.reviewer?.login).filter((login): login is string => Boolean(login));
}

/**
 * What an environment enforces besides who reviews it, or `UNREADABLE` when
 * any part of it was not described.
 */
function environmentProtection(
  environment: RawEnvironment,
): EnvironmentProtection | typeof UNREADABLE {
  const rules = environment.protection_rules;
  const branches = environment.deployment_branch_policy;
  if (!rules || branches === undefined) return UNREADABLE;

  const timer = rules.find((r) => r.type === 'wait_timer');
  const review = rules.find((r) => r.type === 'required_reviewers');
  const wait = timer ? timer.wait_timer : 0;
  const selfReview = review ? review.prevent_self_review : false;
  if (typeof wait !== 'number' || typeof selfReview !== 'boolean') return UNREADABLE;
  if (
    branches !== null &&
    (typeof branches.protected_branches !== 'boolean' ||
      typeof branches.custom_branch_policies !== 'boolean')
  ) {
    return UNREADABLE;
  }

  return {
    wait_timer: wait,
    prevent_self_review: selfReview,
    deployment_branch_policy:
      branches === null
        ? null
        : {
            protected_branches: branches.protected_branches,
            custom_branch_policies: branches.custom_branch_policies,
          },
  };
}
