/** Organisation roles and who holds them. */

import type { Octokit } from '@octokit/rest';
import { entryNamed } from '../../core/names.js';
import { readRole } from './model.js';
import type { ExistingRole } from '../../types/index.js';

/**
 * Whether a holder was given the role itself. One who has it only through a
 * team is listed as `indirect`.
 */
function isHeld({ assignment }: { assignment?: string }): boolean {
  return assignment !== 'indirect';
}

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
  onError?: (error: unknown, role?: string) => void,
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
  } catch (error) {
    onError?.(error);
    return undefined;
  }

  for (const name of wanted) {
    const role = entryNamed(roles, name)?.[1];
    if (role === undefined) continue;
    try {
      const users = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/users', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ login?: string; assignment?: string }>;
      const teams = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/teams', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ slug?: string; assignment?: string }>;
      role.users = users.filter(isHeld).flatMap((entry) => entry.login || []);
      role.teams = teams.filter(isHeld).flatMap((entry) => entry.slug || []);
      role.indirect = users.filter((entry) => !isHeld(entry)).flatMap((entry) => entry.login || []);
    } catch (error) {
      /** Left absent rather than empty, so nobody is granted a role they hold. */
      onError?.(error, name);
    }
  }

  return roles;
}
