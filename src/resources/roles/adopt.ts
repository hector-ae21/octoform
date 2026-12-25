/** Who holds each organization role, read back as configuration. */

import { omitting, sortedEntries, unreadOmission } from '../adoption.js';
import { readOrganizationRoles } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
  RoleHolders,
} from '../../types/index.js';

const byName = (first: string, second: string): number => first.localeCompare(second);

export async function adoptRoles({
  octokit,
  owner,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const family = 'organization.roles';
  const listed = await readOrganizationRoles(octokit, owner, [], omitting(omitted, family));
  if (!listed) return { omitted: omitted.length > 0 ? omitted : [unreadOmission(family)] };
  const held = await readOrganizationRoles(octokit, owner, Object.keys(listed), (error, role) =>
    omitting(omitted, role === undefined ? family : `${family}.${role}`)(error),
  );

  const roles: Record<string, RoleHolders> = {};
  for (const [name, { users = [], teams = [] }] of sortedEntries(held ?? {})) {
    if (users.length === 0 && teams.length === 0) continue;
    roles[name] = {
      ...(users.length > 0 ? { users: [...users].sort(byName) } : {}),
      ...(teams.length > 0 ? { teams: [...teams].sort(byName) } : {}),
    };
  }

  return { ...(Object.keys(roles).length > 0 ? { policy: { roles } } : {}), omitted };
}
