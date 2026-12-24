/** Organisation roles and who holds them. */

import type { Octokit } from '@octokit/rest';
import { readRole } from './model.js';
import type { ExistingRole } from '../../types/index.js';

/**
 * The organization's roles, by name, and who holds each of the named ones.
 *
 * The listing is what turns a name in a configuration file into the id the
 * assignment endpoints take. Holders are only read for the roles a policy
 * actually names, at two requests each.
 *
 * @param wanted - Role names the policy declares; others are listed but not
 *   asked about, since nothing is going to be compared against them.
 *
 * @deprecated Use {@link plan}, which reads what its policy declares.
 */
export async function readOrganizationRoles(
  octokit: Octokit,
  org: string,
  wanted: readonly string[],
): Promise<Record<string, ExistingRole> | undefined> {
  let roles: Record<string, ExistingRole>;
  try {
    const { data } = await octokit.request('GET /orgs/{org}/organization-roles', { org });
    const listed = (data as { roles?: Array<Parameters<typeof readRole>[0]> }).roles;
    if (!Array.isArray(listed)) return undefined;
    roles = {};
    for (const raw of listed) {
      const role = readRole(raw);
      if (role) roles[role.name] = role;
    }
  } catch {
    return undefined;
  }

  for (const name of wanted) {
    const role = roles[name];
    if (role === undefined) continue;
    try {
      const users = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/users', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ login?: string }>;
      const teams = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/teams', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ slug?: string }>;
      role.users = users.map((entry) => entry.login).filter((login): login is string => !!login);
      role.teams = teams.map((entry) => entry.slug).filter((slug): slug is string => !!slug);
    } catch {
      /** Left absent rather than empty, so nobody is granted a role they hold. */
    }
  }

  return roles;
}
