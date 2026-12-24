/** The rulesets an organization aims at its repositories. */

import type { Octokit } from '@octokit/rest';
import { readRuleset } from '../rules/rulesets.js';
import type { ExistingRuleset, OnReadError } from '../../types/index.js';

/**
 * Rulesets the organization aims at its repositories.
 *
 * Same shape as the repository listing and the same extra request per ruleset,
 * for the same reason: the list endpoint returns summaries with no rules and
 * no conditions in them, and the conditions are the half that says which
 * repositories are affected.
 *
 * @deprecated Use {@link plan}, which reads what its policy declares.
 */
export async function readOrganizationRulesets(
  octokit: Octokit,
  org: string,
  onError?: OnReadError,
): Promise<ExistingRuleset[] | undefined> {
  try {
    const summaries = (await octokit.paginate('GET /orgs/{org}/rulesets', {
      org,
      per_page: 100,
    })) as Array<{ id: number; name: string }>;

    return await Promise.all(
      summaries.map(async (summary) => {
        const { data } = await octokit.request('GET /orgs/{org}/rulesets/{ruleset_id}', {
          org,
          ruleset_id: summary.id,
        });
        return readRuleset(data as Parameters<typeof readRuleset>[0]);
      }),
    );
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}
