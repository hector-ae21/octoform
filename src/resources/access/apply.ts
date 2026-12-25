/** Sending the grants and revocations of a repository. */

import { REVOKED, grantLevel, invitationLevel } from './levels.js';
import type { PlannedChange, ResourceScopes } from '../../types/index.js';

/** A collaborator to change, or a team. */
export interface AccessPayload {
  login?: string;
  slug?: string;
  level: string;
  /** The pending invitation the change is made to. */
  invitation?: number;
  /** An expired invitation to delete before granting. */
  expired?: number;
}

type Context = ResourceScopes['repository']['write'];

/** Grant, amend or revoke what one login holds. */
export async function sendCollaborator(
  { octokit, owner, repo }: Context,
  change: PlannedChange<AccessPayload>,
): Promise<void> {
  const payload = change.payload;
  if (!payload?.login) throw new Error('no collaborator to change');
  const { login, level, invitation, expired } = payload;

  if (level === REVOKED) {
    /**
     * An invitation is withdrawn through its own endpoint; removing the
     * collaborator would not touch one that has never been accepted.
     */
    if (invitation !== undefined) {
      await octokit.request('DELETE /repos/{owner}/{repo}/invitations/{invitation_id}', {
        owner,
        repo: repo,
        invitation_id: invitation,
      });
      return;
    }
    await octokit.request('DELETE /repos/{owner}/{repo}/collaborators/{username}', {
      owner,
      repo: repo,
      username: login,
    });
    return;
  }

  /**
   * Amending the pending invitation rather than re-sending it: the
   * second one would be refused, and cancelling to re-invite would throw
   * away an invitation somebody may be about to accept.
   */
  if (invitation !== undefined) {
    const amend: string = 'PATCH /repos/{owner}/{repo}/invitations/{invitation_id}';
    await octokit.request(amend, {
      owner,
      repo: repo,
      invitation_id: invitation,
      permissions: invitationLevel(level),
    });
    return;
  }

  if (expired !== undefined) {
    try {
      await octokit.request('DELETE /repos/{owner}/{repo}/invitations/{invitation_id}', {
        owner,
        repo: repo,
        invitation_id: expired,
      });
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error;
    }
  }

  await octokit.request('PUT /repos/{owner}/{repo}/collaborators/{username}', {
    owner,
    repo: repo,
    username: login,
    permission: grantLevel(level),
  });
}

/** Grant or revoke what one team holds. */
export async function sendTeam(
  { octokit, owner, repo }: Context,
  change: PlannedChange<AccessPayload>,
): Promise<void> {
  const payload = change.payload;
  if (!payload?.slug) throw new Error('no team grant to change');
  const route =
    payload.level === REVOKED
      ? 'DELETE /orgs/{org}/teams/{team_slug}/repos/{owner}/{repo}'
      : 'PUT /orgs/{org}/teams/{team_slug}/repos/{owner}/{repo}';
  await octokit.request(route, {
    org: owner,
    team_slug: payload.slug,
    owner,
    repo: repo,
    ...(payload.level === REVOKED ? {} : { permission: grantLevel(payload.level) }),
  });
}
