/** The custom property values set on a repository. */

import type { Octokit } from '@octokit/rest';
import { entryNamed } from '../../core/names.js';
import { RateLimitError, errorStatus } from '../../transports/errors.js';
import type { OnReadError } from '../../types/index.js';

/** One property of a repository as GitHub lists it. */
interface ListedValue {
  property_name?: string;
  value?: string | string[] | null;
}

/** The values that are set, by property name. */
function valuesOf(listed: readonly ListedValue[]): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};
  for (const { property_name: name, value } of listed) {
    if (name && value !== null && value !== undefined) values[name] = value;
  }
  return values;
}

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
    return Array.isArray(data) ? valuesOf(data as ListedValue[]) : undefined;
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * The custom property values of every repository in the organization, by
 * repository name, or `undefined` when GitHub refuses the listing.
 *
 * Custom properties are an organization-only feature: callers should not
 * invoke this for a personal account at all, since there is nothing to read
 * there, not even an empty result.
 *
 * @throws RateLimitError when the request limit stopped the listing, which says
 *   nothing about what the token may read.
 */
export async function readListedPropertyValues(
  octokit: Octokit,
  org: string,
): Promise<Map<string, Record<string, string | string[]>> | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/properties/values', {
      org,
      per_page: 100,
    });
    return new Map(
      (pages as Array<{ repository_name: string; properties?: ListedValue[] }>).flatMap((entry) =>
        entry.properties ? [[entry.repository_name, valuesOf(entry.properties)] as const] : [],
      ),
    );
  } catch (error) {
    const status = errorStatus(error);
    if (!(error instanceof RateLimitError) && (status === 403 || status === 404)) return undefined;
    throw error;
  }
}

/** One custom property of each repository of a listing that has a value for it. */
export function propertyOf(
  listed: ReadonlyMap<string, Record<string, string | string[]>>,
  property: string,
): Map<string, string> {
  const values = new Map<string, string>();
  for (const [repository, held] of listed) {
    const value = entryNamed(held, property)?.[1];
    if (value) values.set(repository, value as string);
  }
  return values;
}

/**
 * Read one custom property for every repository in the organization.
 *
 * Custom properties are an organization-only feature: callers should not
 * invoke this for a personal account at all, since there is nothing to read
 * there, not even an empty result. `undefined` means the values could not be
 * read, because the token or the organization's plan does not allow it, which
 * is not the same as no repository having one.
 *
 * @throws RateLimitError when the request limit stopped the listing.
 */
export async function readPropertyValues(
  octokit: Octokit,
  org: string,
  property: string,
): Promise<Map<string, string> | undefined> {
  const listed = await readListedPropertyValues(octokit, org);
  return listed && propertyOf(listed, property);
}
