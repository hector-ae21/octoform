/** Who has access to a repository, read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { sameName } from '../../core/names.js';
import { omitting, sortedEntries, unreadOmission } from '../adoption.js';
import { listCollaborators, listRepositoryTeams } from './read.js';
import type { Adoption, AdoptionContexts, Omission, PolicySet } from '../../types/index.js';

/**
 * The levels GitHub answered for, of the logins or slugs the file can grant.
 * Nothing is revoked by what is left out.
 */
function grants(
  family: string,
  held: Readonly<Record<string, string | typeof UNREADABLE>>,
  omitted: Omission[],
  grantable: (name: string, level: string) => boolean,
): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [name, level] of sortedEntries(held)) {
    if (level === UNREADABLE) omitted.push(unreadOmission(`${family}.${name}`));
    else if (grantable(name, level)) found[name] = level;
  }
  return found;
}

export async function adoptAccess({
  octokit,
  owner,
  ownerKind,
  repo,
}: AdoptionContexts['repository']): Promise<Adoption<PolicySet>> {
  const omitted: Omission[] = [];
  const access: NonNullable<PolicySet['access']> = {};

  const collaborators = await listCollaborators(
    octokit,
    owner,
    repo.name,
    omitting(omitted, 'access.users'),
  );
  if (collaborators) {
    const users = grants('access.users', collaborators, omitted, (login, level) => {
      if (ownerKind === 'org') return true;
      if (sameName(login, owner)) return false;
      if (level === 'write') return true;
      omitted.push({
        family: `access.users.${login}`,
        reason: 'a personal repository only grants write',
      });
      return false;
    });
    if (Object.keys(users).length > 0) access.users = users;
  }

  if (ownerKind === 'org') {
    const held = await listRepositoryTeams(
      octokit,
      owner,
      repo.name,
      omitting(omitted, 'access.teams'),
    );
    if (held) {
      const teams = grants(
        'access.teams',
        held.levels,
        omitted,
        (slug) => held.inherited[slug] === undefined,
      );
      if (Object.keys(teams).length > 0) access.teams = teams;
    }
  }

  return { ...(Object.keys(access).length > 0 ? { policy: { access } } : {}), omitted };
}
