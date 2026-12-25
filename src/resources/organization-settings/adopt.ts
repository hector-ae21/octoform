/** The settings of an organization read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { omitting, unreadOmission } from '../adoption.js';
import { getOrganizationDetail } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
} from '../../types/index.js';

export async function adoptOrganizationSettings({
  octokit,
  owner,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const settings = await getOrganizationDetail(
    octokit,
    owner,
    omitting(omitted, 'organization.profile, organization.members'),
  );
  const groups: Record<string, Record<string, unknown>> = {};
  const unread: string[] = [];
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (value === UNREADABLE) {
      unread.push(key);
      continue;
    }
    if (value === null || value === '') continue;
    const [, group = '', name = ''] = key.split('.');
    (groups[group] ??= {})[name] = value;
  }
  if (unread.length > 0) omitted.push(unreadOmission(unread.join(', ')));

  return {
    ...(Object.keys(groups).length > 0 ? { policy: groups as OrganizationPolicy } : {}),
    omitted,
  };
}
