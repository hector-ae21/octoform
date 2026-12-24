/** Writing custom property values, for one repository or for several at once. */

import type { Octokit } from '@octokit/rest';
import { batchPropertyValues } from './batch.js';
import { describeError } from '../outcomes.js';
import type { AppliedChange, Change } from '../../types/index.js';

/**
 * Set the same property values on a group of repositories in one request.
 *
 * The organization endpoint takes up to thirty repositories at a time, which
 * is what makes a run over a whole type cost one request rather than one per
 * repository. It also needs organization permission, where the repository's
 * own endpoint needs only the repository's — so the caller decides which is
 * worth using, and only spends the larger permission when it buys something.
 *
 * @deprecated Use {@link applyPropertyValues} with the changes of a plan.
 */
export async function setPropertyValues(
  octokit: Octokit,
  org: string,
  repos: string[],
  properties: Array<{ property_name: string; value: string | string[] | null }>,
): Promise<void> {
  await octokit.request('PATCH /orgs/{org}/properties/values', {
    org,
    repository_names: repos,
    properties,
  });
}

/**
 * Set custom property values, spending as few requests as the endpoints allow.
 *
 * A group of repositories asking for the same values goes through the
 * organization's endpoint, which takes thirty at a time. A single repository
 * goes through its own, which needs only that repository's permission — there
 * is nothing to save by reaching for the wider one when the request count is
 * the same either way.
 *
 * A shared request has a shared outcome. GitHub does not say which repository
 * it refused, so every repository in a failed batch is reported failed with
 * the same message rather than octoform inventing an attribution.
 */
export async function applyPropertyValues(
  octokit: Octokit,
  owner: string,
  planned: Change[],
): Promise<Array<AppliedChange & { outcome: 'applied' | 'failed' }>> {
  const changes = planned.filter((change) => change.key.startsWith('properties.'));
  if (changes.length === 0) return [];

  const results: Array<AppliedChange & { outcome: 'applied' | 'failed' }> = [];
  for (const batch of batchPropertyValues(changes)) {
    const single = batch.repositories.length === 1 ? batch.repositories[0] : undefined;
    try {
      if (single !== undefined) {
        await octokit.request('PATCH /repos/{owner}/{repo}/properties/values', {
          owner,
          repo: single,
          properties: batch.properties,
        });
      } else {
        await setPropertyValues(octokit, owner, batch.repositories, batch.properties);
      }
      results.push(...batch.changes.map((change) => ({ ...change, outcome: 'applied' as const })));
    } catch (error) {
      const message =
        batch.repositories.length === 1
          ? describeError(error)
          : `${describeError(error)} (one request covering ${batch.repositories.length} repositories)`;
      results.push(
        ...batch.changes.map((change) => ({
          ...change,
          outcome: 'failed' as const,
          error: message,
        })),
      );
    }
  }
  return results;
}
