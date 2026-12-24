/** Who has access to a repository, and who has been invited. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { canonicalLevel, readLevel } from '../../core/access.js';
import type { ExistingInvitation } from '../../types/index.js';

/**
 * Collaborators granted access on this repository itself, by login.
 *
 * `affiliation: direct` is the whole point of the call. The default listing
 * also returns everyone who reaches the repository through a team or the
 * organisation's base permission, and a policy reconciled against that would
 * offer to revoke grants that were never made here — a request GitHub accepts
 * and that changes nothing, reported as though it had.
 */
export async function listCollaborators(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<Record<string, string | typeof UNREADABLE> | undefined> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/collaborators', {
      owner,
      repo,
      affiliation: 'direct',
      per_page: 100,
    });
    const held: Record<string, string | typeof UNREADABLE> = {};
    for (const entry of pages as Array<{
      login?: string;
      role_name?: string;
      permissions?: Record<string, boolean>;
    }>) {
      if (entry.login)
        held[entry.login] = readLevel(entry.role_name, entry.permissions) ?? UNREADABLE;
    }
    return held;
  } catch {
    return undefined;
  }
}

/**
 * Invitations sent and not yet answered, by the login they were sent to.
 *
 * One without a login is left out: access is only ever declared and revoked
 * by login, so no declared grant could refer to it.
 *
 * Adding a collaborator who is not one already creates one of these rather
 * than access. Reading them is what stops a plan re-sending the same
 * invitation on every run until somebody happens to accept it.
 */
export async function listInvitations(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<Record<string, ExistingInvitation> | undefined> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/invitations', {
      owner,
      repo,
      per_page: 100,
    });
    const pending: Record<string, ExistingInvitation> = {};
    for (const entry of pages as Array<{
      id?: number;
      permissions?: string;
      invitee?: { login?: string } | null;
    }>) {
      const login = entry.invitee?.login;
      if (login && entry.id !== undefined) {
        pending[login] = { id: entry.id, level: canonicalLevel(entry.permissions ?? '') };
      }
    }
    return pending;
  } catch {
    return undefined;
  }
}

/** Teams with access to this repository, by slug. */
export async function listRepositoryTeams(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<Record<string, string | typeof UNREADABLE> | undefined> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/teams', {
      owner,
      repo,
      per_page: 100,
    });
    const held: Record<string, string | typeof UNREADABLE> = {};
    for (const entry of pages as Array<{
      slug?: string;
      permission?: string;
      permissions?: Record<string, boolean>;
    }>) {
      if (entry.slug)
        held[entry.slug] = readLevel(entry.permission, entry.permissions) ?? UNREADABLE;
    }
    return held;
  } catch {
    return undefined;
  }
}
