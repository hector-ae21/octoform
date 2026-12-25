/** The teams of an organization and who is on them, read back as configuration. */

import { omitting, sortedEntries, stated, unreadOmission } from '../adoption.js';
import { readTeamMembers, readTeams } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
  TeamMembership,
  TeamPolicy,
  TeamRole,
} from '../../types/index.js';

/** Never authoritative, so nobody is removed for not being written down. */
function membershipOf(held: Readonly<Record<string, TeamRole>>): TeamMembership {
  const logins = (role: TeamRole): string[] =>
    sortedEntries(held)
      .filter(([, holds]) => holds === role)
      .map(([login]) => login);
  return stated({ maintainers: logins('maintainer'), members: logins('member') });
}

export async function adoptTeams({
  octokit,
  owner,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const held = await readTeams(octokit, owner, omitting(omitted, 'organization.teams'));
  const teams: Record<string, TeamPolicy> = {};
  for (const [slug, team] of sortedEntries(held ?? {})) {
    const family = `organization.teams.${slug}.membership`;
    const failures = omitted.length;
    const members = await readTeamMembers(octokit, owner, slug, omitting(omitted, family));
    if (!members && omitted.length === failures) omitted.push(unreadOmission(family));
    const membership = members ? membershipOf({ ...members.pending, ...members.active }) : {};
    teams[slug] = stated({
      name: team.name === slug ? undefined : team.name,
      description: team.description,
      privacy: team.privacy,
      notifications: team.notifications,
      parent: team.parent,
      membership: Object.keys(membership).length > 0 ? membership : undefined,
    }) as TeamPolicy;
  }

  return { ...(Object.keys(teams).length > 0 ? { policy: { teams } } : {}), omitted };
}
