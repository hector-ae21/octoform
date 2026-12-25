/** The custom property values set on a repository. */

import type { Octokit } from '@octokit/rest';
import { errorStatus } from '../../transports/errors.js';
import type { OnReadError } from '../../types/index.js';

/** Custom property values set on one repository, by property name. */
export async function readRepositoryProperties(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError?: OnReadError,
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
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * Read one custom property for every repository in the organization.
 *
 * Custom properties are an organization-only feature: callers should not
 * invoke this for a personal account at all, since there is nothing to read
 * there, not even an empty result. `undefined` means the values could not be
 * read, because the token or the organization's plan does not allow it, which
 * is not the same as no repository having one.
 */
export async function readPropertyValues(
  octokit: Octokit,
  org: string,
  property: string,
): Promise<Map<string, string> | undefined> {
  const values = new Map<string, string>();
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/properties/values', {
      org,
      per_page: 100,
    });
    for (const entry of pages as Array<{
      repository_name: string;
      properties: Array<{ property_name: string; value: string | null }>;
    }>) {
      const match = entry.properties?.find((p) => p.property_name === property);
      if (match?.value) values.set(entry.repository_name, match.value);
    }
  } catch (error) {
    const status = errorStatus(error);
    if (status === 403 || status === 404) return undefined;
    throw error;
  }
  return values;
}
