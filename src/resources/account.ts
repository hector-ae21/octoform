/** What a run asks GitHub about the account it is authenticated as. */

import type { Octokit } from '@octokit/rest';
import { nameKey } from '../core/names.js';
import { errorStatus } from '../transports/errors.js';
import { metSpentLimit } from '../transports/resilience.js';
import type { OnReadError, RunningAccount } from '../types/index.js';

/**
 * The account a run is authenticated as. Its role in an organization and its
 * membership of each team are asked for at most once, however many callers ask
 * and even while the first request is under way. A failed read is kept too.
 *
 * @param login - Resolves the login, or nothing when the token has no user.
 */
export function runningAccount(
  octokit: Octokit,
  login: () => Promise<string | undefined>,
): RunningAccount {
  const asked = new Map<string, Promise<boolean | undefined>>();
  const failures = new Map<string, unknown>();
  let resolved: Promise<string | undefined> | undefined;
  const who = (): Promise<string | undefined> => (resolved ??= login());

  /** A membership GitHub answers about, or nothing when it cannot be read. */
  const membership = async (
    route: string,
    params: Record<string, string>,
    holds: (data: { role?: string; state?: string }) => boolean,
    onError?: OnReadError,
  ): Promise<boolean | undefined> => {
    const key = nameKey([route, ...Object.values(params)].join(' '));
    let answer = asked.get(key);
    if (answer === undefined) {
      answer = (async () => {
        const username = await who();
        if (username === undefined) return undefined;
        try {
          const { data } = await octokit.request(route, { ...params, username });
          return holds(data as { role?: string; state?: string });
        } catch (error) {
          if (errorStatus(error) === 404) return false;
          failures.set(key, error);
          return undefined;
        }
      })();
      asked.set(key, answer);
    }
    const held = await answer;
    if (failures.has(key)) {
      metSpentLimit(failures.get(key));
      onError?.(failures.get(key));
    }
    return held;
  };

  return {
    login: who,
    isOwner: (org, onError) =>
      membership(
        'GET /orgs/{org}/memberships/{username}',
        { org },
        ({ role, state }) => role === 'admin' && state === 'active',
        onError,
      ),
    isMember: (org, slug, onError) =>
      membership(
        'GET /orgs/{org}/teams/{team_slug}/memberships/{username}',
        { org, team_slug: slug },
        ({ state }) => state === 'active',
        onError,
      ),
  };
}
