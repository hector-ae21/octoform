/** The Actions policies of one scope, and the ids of the actors declared ones name. */

import type { Octokit } from '@octokit/rest';
import { paginateAll } from '../../transports/rest.js';
import { identityKey } from '../rules/identity.js';
import { resolveIdentities } from '../rules/resolve.js';
import { actorNames, readActionsPolicy } from './model.js';
import type {
  ActionsProtectionPolicy,
  ExistingActionsPolicy,
  OnReadError,
  Resolution,
} from '../../types/index.js';

/** Where the policies of one scope are read and written. */
export interface PolicyScope {
  /** The route of the collection. */
  route: '/repos/{owner}/{repo}/actions/policies' | '/orgs/{org}/actions/policies';
  parameters: Record<string, string>;
  /** The `source_type` of a policy that belongs to the scope itself. */
  source: 'Repository' | 'Organization';
}

/**
 * The stored policies that have a declared name, or all of them when none are
 * given. Those inherited from a wider scope are left out.
 *
 * The listing returns summaries without conditions or rules, so each one is
 * fetched again by id.
 */
export async function readActionsPolicies(
  octokit: Octokit,
  scope: PolicyScope,
  declared: readonly ActionsProtectionPolicy[] | undefined,
  onError?: OnReadError,
): Promise<ExistingActionsPolicy[] | undefined> {
  const names = declared && new Set(declared.map(({ name }) => name));
  try {
    const summaries = (await paginateAll(octokit, `GET ${scope.route}`, {
      ...scope.parameters,
      ...(scope.source === 'Repository' ? { has_parents: false } : {}),
    })) as Array<{ id: number; name: string; source_type?: string }>;
    const own = summaries.filter(
      ({ name, source_type }) =>
        (names?.has(name) ?? true) && (source_type === undefined || source_type === scope.source),
    );
    return await Promise.all(
      own.map(async ({ id }) => {
        const route: string = `GET ${scope.route}/{policy_id}`;
        const { data } = await octokit.request(route, { ...scope.parameters, policy_id: id });
        return readActionsPolicy(data as Parameters<typeof readActionsPolicy>[0]);
      }),
    );
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * The ids of the actors the policies name, or `undefined` when they name none.
 * A lookup that fails is reported against every policy that names the actor.
 *
 * @param prefix - The key prefix of the policies, such as `actions_policies.`.
 */
export async function resolveActors(
  octokit: Octokit,
  owner: string,
  declared: readonly ActionsProtectionPolicy[],
  prefix: string,
  failed?: (claim: string, failure: unknown) => void,
): Promise<Resolution | undefined> {
  const names = actorNames(declared);
  if (names.length === 0) return undefined;
  const unresolved = new Map<string, unknown>();
  const resolution = await resolveIdentities(octokit, owner, names, (error, resolvable) =>
    unresolved.set(identityKey(resolvable), error),
  );
  for (const policy of declared) {
    for (const resolvable of actorNames([policy])) {
      const key = identityKey(resolvable);
      if (unresolved.has(key)) failed?.(`${prefix}${policy.name}`, unresolved.get(key));
    }
  }
  return resolution;
}
