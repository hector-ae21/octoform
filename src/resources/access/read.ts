/** Who has access to a repository, and who has been invited. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { canonicalLevel, readLevel } from './levels.js';
import { entryNamed } from '../../core/names.js';
import type {
  ExistingInvitation,
  OnReadError,
  RepoStructure,
  RunningAccount,
  TeamReach,
} from '../../types/index.js';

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
  onError?: OnReadError,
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
  } catch (error) {
    onError?.(error);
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
 * invitation on every run until somebody happens to accept it. One that expired
 * is still listed, and is marked as such.
 */
export async function listInvitations(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError?: OnReadError,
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
      expired?: boolean;
    }>) {
      const login = entry.invitee?.login;
      if (login && entry.id !== undefined) {
        pending[login] = {
          id: entry.id,
          level: canonicalLevel(entry.permissions ?? ''),
          ...(entry.expired ? { expired: true } : {}),
        };
      }
    }
    return pending;
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * What the running account would lose with each of some teams on a repository.
 *
 * A team matters only to a member of it who is in no other team that keeps
 * admin, does not own the organization and holds no admin access granted
 * directly. Each question is asked only while the ones before it leave the
 * answer open.
 *
 * @param slugs - The teams this run takes admin access from.
 * @param staying - The other teams with admin access to the repository.
 * @param direct - The direct collaborators, when they were already read.
 */
export async function readTeamReach(
  octokit: Octokit,
  owner: string,
  repo: string,
  slugs: readonly string[],
  staying: readonly string[],
  account: RunningAccount,
  direct?: Record<string, string | typeof UNREADABLE>,
  onError?: OnReadError,
): Promise<Record<string, TeamReach>> {
  const actor = (await account.login()) as string;
  let held: Promise<TeamReach> | undefined;
  const otherwise = async (): Promise<TeamReach> => {
    let unread = false;
    for (const slug of staying) {
      const member = await account.isMember(owner, slug, onError);
      if (member === true) return 'spare';
      unread ||= member === undefined;
    }
    const owns = await account.isOwner(owner, onError);
    if (owns === true) return 'spare';
    const collaborators = direct ?? (await listCollaborators(octokit, owner, repo, onError));
    const level = entryNamed(collaborators, actor)?.[1];
    if (level === 'admin') return 'spare';
    unread ||= owns === undefined || collaborators === undefined || level === UNREADABLE;
    return unread ? 'unread' : 'needed';
  };

  const reach: Record<string, TeamReach> = {};
  for (const slug of slugs) {
    const member = await account.isMember(owner, slug, onError);
    if (member === undefined) reach[slug] = 'unread';
    else if (!member) reach[slug] = 'spare';
    else reach[slug] = await (held ??= otherwise());
  }
  return reach;
}

/**
 * Teams with access to this repository: the level of each by slug, the slugs
 * of those whose level gives admin access, and the source of each level that
 * GitHub says is not a grant on the repository. An entry without
 * `access_source` is a grant on the repository.
 */
export async function listRepositoryTeams(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError?: OnReadError,
): Promise<
  | {
      levels: Record<string, string | typeof UNREADABLE>;
      admins: string[];
      inherited: NonNullable<RepoStructure['inheritedTeamAccess']>;
    }
  | undefined
> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/teams', {
      owner,
      repo,
      per_page: 100,
    });
    const levels: Record<string, string | typeof UNREADABLE> = {};
    const admins: string[] = [];
    const inherited: NonNullable<RepoStructure['inheritedTeamAccess']> = {};
    for (const entry of pages as Array<{
      slug?: string;
      permission?: string;
      permissions?: Record<string, boolean>;
      access_source?: 'direct' | 'organization' | 'enterprise';
    }>) {
      if (!entry.slug) continue;
      if (entry.access_source && entry.access_source !== 'direct') {
        inherited[entry.slug] = entry.access_source;
      }
      const level = readLevel(entry.permission, entry.permissions);
      levels[entry.slug] = level ?? UNREADABLE;
      if (level === 'admin' || entry.permissions?.admin === true) admins.push(entry.slug);
    }
    return { levels, admins, inherited };
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}
