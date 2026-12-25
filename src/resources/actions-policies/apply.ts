/** Sending the Actions policies of one scope. */

import type { Octokit } from '@octokit/rest';
import { identityKey } from '../rules/identity.js';
import { resolveIdentities } from '../rules/resolve.js';
import { actorNames, policyBody } from './model.js';
import type { PolicyPayload } from './plan.js';
import type { PolicyScope } from './read.js';
import type { Resolution } from '../../types/index.js';

/**
 * Create or update one policy.
 *
 * A team the same run created has no id in the payload, so it is looked up now.
 *
 * @param conditions - Conditions of the scope, sent beside the workflow paths.
 * @throws Error when an actor still has no id; nothing is sent then.
 */
export async function sendActionsPolicy(
  octokit: Octokit,
  owner: string,
  scope: PolicyScope,
  payload: PolicyPayload | undefined,
  conditions?: Record<string, unknown>,
): Promise<void> {
  if (!payload) throw new Error('no Actions policy to apply');
  const { policy, id, existing } = payload;
  const held: Resolution = new Map(Object.entries(payload.actors));
  const missing = actorNames([policy]).filter((resolvable) => !held.has(identityKey(resolvable)));
  const found = await resolveIdentities(
    octokit,
    owner,
    missing.filter(({ kind }) => kind === 'team'),
  );
  const resolution: Resolution = new Map([...held, ...found]);
  const unresolved = missing.filter(
    (resolvable) => typeof resolution.get(identityKey(resolvable)) !== 'number',
  );
  if (unresolved.length > 0) {
    const names = unresolved.map(({ kind, name }) => `${kind} "${name}"`).join(', ');
    throw new Error(`nothing was sent: no id was resolved for the ${names}`);
  }

  const body = policyBody(policy, existing, resolution);
  if (conditions) {
    body.conditions = { ...(body.conditions as Record<string, unknown>), ...conditions };
  }
  const route: string = id === undefined ? `POST ${scope.route}` : `PUT ${scope.route}/{policy_id}`;
  await octokit.request(route, {
    ...scope.parameters,
    ...(id === undefined ? {} : { policy_id: id }),
    ...body,
  });
}
