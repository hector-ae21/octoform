/** Teams and who is on each one. */

import type { Octokit } from '@octokit/rest';
import { readTeam } from './model.js';
import type { ExistingTeam, OnReadError, TeamMembers, TeamRole } from '../../types/index.js';

/**
 * Every team the token can see, by slug.
 *
 * GitHub's listing is what is "visible to the authenticated user", so a secret
 * team a token cannot see is simply not here. That is why this returns nothing
 * on failure rather than an empty map: the two answers lead to opposite
 * behavior, and reading a failure as "the organization has no teams" would
 * plan to create every one of them.
 */
export async function readTeams(
  octokit: Octokit,
  org: string,
  onError?: OnReadError,
): Promise<Record<string, ExistingTeam> | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/teams', { org, per_page: 100 });
    const teams: Record<string, ExistingTeam> = {};
    for (const raw of pages as Array<Parameters<typeof readTeam>[0]>) {
      const team = readTeam(raw);
      if (team) teams[team.slug] = team;
    }
    return teams;
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * The role somebody holds or was offered on a team, or nothing when they are not
 * on it.
 *
 * @throws When GitHub cannot say.
 */
export async function readTeamRole(
  octokit: Octokit,
  org: string,
  slug: string,
  username: string,
): Promise<string | undefined> {
  try {
    const { data } = await octokit.request(
      'GET /orgs/{org}/teams/{team_slug}/memberships/{username}',
      { org, team_slug: slug, username },
    );
    return (data as { role?: string }).role;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return undefined;
    throw error;
  }
}

/** The logins of the organization owners, or nothing when they could not be read. */
export async function readOwners(octokit: Octokit, org: string): Promise<string[] | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/members', {
      org,
      role: 'admin',
      per_page: 100,
    });
    return (pages as Array<{ login?: string }>).flatMap((entry) => entry.login || []);
  } catch {
    return undefined;
  }
}

/**
 * Who is on a team, with the people who have answered kept apart from the
 * people who have only been asked.
 *
 * Three requests, and a fourth per pending person. The two role listings
 * partition the active members, so their roles come for free rather than
 * costing a request each. The pending ones cannot: GitHub says the `role` on a
 * team invitation "refers to the Organization Invitation role", not the team
 * one, so the team role is asked for per pending person instead of guessed —
 * which in the steady state is nobody.
 *
 * @deprecated Use {@link plan}, which reads what its policy declares.
 */
export async function readTeamMembers(
  octokit: Octokit,
  org: string,
  slug: string,
  onError?: OnReadError,
): Promise<TeamMembers | undefined> {
  try {
    const active: Record<string, TeamRole> = {};
    for (const role of ['member', 'maintainer'] as const) {
      const pages = await octokit.paginate('GET /orgs/{org}/teams/{team_slug}/members', {
        org,
        team_slug: slug,
        role,
        per_page: 100,
      });
      for (const entry of pages as Array<{ login?: string }>) {
        if (entry.login) active[entry.login] = role;
      }
    }

    const invited = (await octokit.paginate('GET /orgs/{org}/teams/{team_slug}/invitations', {
      org,
      team_slug: slug,
      per_page: 100,
    })) as Array<{ login?: string | null }>;

    const pending: Record<string, TeamRole> = {};
    for (const entry of invited) {
      /** An invitation sent to an email address has no login to match against. */
      if (!entry.login) continue;
      const { data } = await octokit.request(
        'GET /orgs/{org}/teams/{team_slug}/memberships/{username}',
        { org, team_slug: slug, username: entry.login },
      );
      const membership = data as { role?: string; state?: string };
      if (membership.state !== 'pending') continue;
      pending[entry.login] = membership.role === 'maintainer' ? 'maintainer' : 'member';
    }

    return { active, pending };
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}
