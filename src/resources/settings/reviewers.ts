/** The ids of the teams and organization roles a bypass names. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { entryNamed } from '../../core/names.js';
import { readOrganizationRoles } from '../roles/read.js';
import { identityKey } from '../rules/identity.js';
import { resolveIdentities } from '../rules/resolve.js';
import { reviewerReference } from './security.js';
import type { BypassReviewerLookup, BypassReviewerPolicy, OnReadError } from '../../types/index.js';

/**
 * A name that does not exist is answered with `null`, and one that could not be
 * looked up is left out.
 */
export async function lookupReviewers(
  octokit: Octokit,
  owner: string,
  wanted: readonly BypassReviewerPolicy[],
  onError: OnReadError,
): Promise<BypassReviewerLookup> {
  const teams = wanted.flatMap(({ team }) =>
    team === undefined ? [] : [{ kind: 'team' as const, name: team }],
  );
  const found = await resolveIdentities(octokit, owner, teams, onError);
  const ids: BypassReviewerLookup['ids'] = {};
  const roles: BypassReviewerLookup['roles'] = {};
  for (const team of teams) {
    const id = found.get(identityKey(team));
    if (id !== UNREADABLE && id !== undefined) ids[reviewerReference({ team: team.name })] = id;
  }
  /** Read even when no role is declared, to name the stored ones. */
  const listed = await readOrganizationRoles(octokit, owner, [], onError);
  if (listed) {
    for (const { id, name } of Object.values(listed)) roles[String(id)] = name;
    for (const { role } of wanted) {
      if (role === undefined) continue;
      ids[reviewerReference({ role })] = entryNamed(listed, role)?.[1].id ?? null;
    }
  }
  return { ids, roles };
}
