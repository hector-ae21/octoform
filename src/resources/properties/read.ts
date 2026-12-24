/** The custom property values set on a repository. */

import type { Octokit } from '@octokit/rest';

/** Custom property values set on one repository, by property name. */
export async function readRepositoryProperties(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<Record<string, string | string[]> | undefined> {
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/properties/values', {
      owner,
      repo,
    });
    if (!Array.isArray(data)) return undefined;
    const values: Record<string, string | string[]> = {};
    for (const entry of data as Array<{
      property_name?: string;
      value?: string | string[] | null;
    }>) {
      if (entry.property_name && entry.value !== null && entry.value !== undefined) {
        values[entry.property_name] = entry.value;
      }
    }
    return values;
  } catch {
    return undefined;
  }
}
