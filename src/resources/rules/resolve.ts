/** Looking up the names a ruleset has to send as numbers. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { movedTo } from '../../core/names.js';
import { errorStatus } from '../../transports/errors.js';
import { identityKey } from './identity.js';
import type { OnReadError, Resolution, Resolvable } from '../../types/index.js';

/**
 * Look up every name a ruleset policy has to send as a number.
 *
 * Done while reading so that a name nobody can find is a blocked line in the
 * plan rather than an exception raised mid-apply, and so that a team named by
 * three rulesets costs one request rather than three.
 *
 * The three answers stay apart on purpose: an id, `null` for a name GitHub
 * does not know, and `UNREADABLE` for a lookup that failed. Reading the last
 * as the middle one would report a perfectly good team as nonexistent because
 * a request timed out.
 */
export async function resolveIdentities(
  octokit: Octokit,
  owner: string,
  names: readonly Resolvable[],
  onError?: (error: unknown, resolvable: Resolvable) => void,
  onMoved?: (resolvable: Resolvable, now: string) => void,
): Promise<Resolution> {
  const entries = await Promise.all(
    names.map(async (resolvable) => {
      const found = await lookupIdentity(
        octokit,
        owner,
        resolvable,
        (error) => onError?.(error, resolvable),
        (now) => onMoved?.(resolvable, now),
      );
      return [identityKey(resolvable), found] as const;
    }),
  );
  return new Map(entries);
}

async function lookupIdentity(
  octokit: Octokit,
  owner: string,
  resolvable: Resolvable,
  onError: OnReadError,
  onMoved: (now: string) => void,
): Promise<number | null | typeof UNREADABLE> {
  const [route, parameters] = identityRequest(owner, resolvable);
  try {
    const { data } = await octokit.request(route, parameters);
    const { owner: asked, repo } = parameters;
    const now = asked && repo ? movedTo(data, asked, repo) : undefined;
    if (now !== undefined) {
      onMoved(now);
      return null;
    }
    const id = (data as { id?: unknown }).id;
    return typeof id === 'number' ? id : UNREADABLE;
  } catch (error) {
    if (errorStatus(error) === 404) return null;
    onError(error);
    return UNREADABLE;
  }
}

function identityRequest(owner: string, resolvable: Resolvable): [string, Record<string, string>] {
  switch (resolvable.kind) {
    case 'user':
      return ['GET /users/{username}', { username: resolvable.name }];
    case 'team':
      return ['GET /orgs/{org}/teams/{team_slug}', { org: owner, team_slug: resolvable.name }];
    case 'app':
      return ['GET /apps/{app_slug}', { app_slug: resolvable.name }];
    case 'repository': {
      const [repoOwner = owner, repoName = resolvable.name] = resolvable.name.split('/');
      return ['GET /repos/{owner}/{repo}', { owner: repoOwner, repo: repoName }];
    }
  }
}

/**
 * Look up the names an organization ruleset has to send as numbers.
 *
 * The same lookup the repository read already does, exposed because an
 * organization ruleset belongs to no repository and so has nowhere else to
 * borrow one from.
 *
 * @deprecated Use {@link plan}, which reads what its policy declares.
 */
export async function resolveOwnerNames(
  octokit: Octokit,
  owner: string,
  names: readonly Resolvable[],
): Promise<Resolution> {
  return resolveIdentities(octokit, owner, names);
}
