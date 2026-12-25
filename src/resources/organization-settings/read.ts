/** The settings an organization holds. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { ORGANIZATION_FIELDS } from './fields.js';
import type { OnReadError, SettingValue } from '../../types/index.js';

/**
 * The organization's own settings, keyed the way a change names them.
 *
 * One request answers all of them: unlike a repository, an organization keeps
 * everything octoform manages here on the object itself. A field GitHub did
 * not return at all reads as `UNREADABLE` rather than as unset, so a policy
 * cannot be planned over an answer that never came.
 */
export async function getOrganizationDetail(
  octokit: Octokit,
  owner: string,
  onError?: OnReadError,
): Promise<Record<string, SettingValue> | undefined> {
  try {
    const response = await octokit.request('GET /orgs/{org}', { org: owner });
    return organizationSettingsOf(response.data as unknown as Record<string, unknown>);
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/** The settings in an answer of `GET /orgs/{org}`, keyed as {@link getOrganizationDetail} does. */
export function organizationSettingsOf(
  data: Readonly<Record<string, unknown>>,
): Record<string, SettingValue> {
  const settings: Record<string, SettingValue> = {};
  for (const [key, field] of Object.entries(ORGANIZATION_FIELDS)) {
    const value = data[field];
    if (value === undefined) {
      settings[key] = UNREADABLE;
    } else if (typeof value === 'boolean' || typeof value === 'string' || value === null) {
      settings[key] = value;
    } else {
      settings[key] = UNREADABLE;
    }
  }
  return settings;
}
