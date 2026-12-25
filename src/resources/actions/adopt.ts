/** The Actions configuration of a repository read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { omitting, unreadOmission } from '../adoption.js';
import { ENDPOINTS, PERMISSIONS, SELECTED_ACTIONS } from './endpoints.js';
import { readEndpoint } from './read.js';
import type { ActionsEndpoint } from './endpoints.js';
import type { Adoption, AdoptionContexts, Omission, PolicySet } from '../../types/index.js';

function setAt(policy: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split('.');
  const last = segments.pop() as string;
  let at = policy;
  for (const segment of segments) at = (at[segment] ??= {}) as Record<string, unknown>;
  at[last] = value;
}

export async function adoptActions({
  octokit,
  owner,
  repo,
}: AdoptionContexts['repository']): Promise<Adoption<PolicySet>> {
  const policy: Record<string, unknown> = {};
  const omitted: Omission[] = [];
  const read = async (endpoint: ActionsEndpoint): Promise<Record<string, unknown> | undefined> => {
    const family = Object.keys(endpoint.fields)
      .map((path) => `actions.${path}`)
      .join(', ');
    const failures = omitted.length;
    const held = await readEndpoint(octokit, endpoint, owner, repo.name, omitting(omitted, family));
    if (held !== UNREADABLE) {
      for (const [path, field] of Object.entries(endpoint.fields)) {
        const value = held[field];
        if (value !== undefined && value !== null) setAt(policy, path, value);
      }
      return held;
    }
    if (omitted.length === failures) omitted.push(unreadOmission(family));
    return undefined;
  };

  let permissions: Record<string, unknown> | undefined;
  for (const endpoint of ENDPOINTS) {
    if (endpoint === SELECTED_ACTIONS) continue;
    if (endpoint.privateOnly && repo.visibility === 'public') continue;
    const held = await read(endpoint);
    if (endpoint === PERMISSIONS) permissions = held;
  }
  if (permissions?.['enabled'] !== false && permissions?.['allowed_actions'] === 'selected') {
    await read(SELECTED_ACTIONS);
  }
  const oidc = policy['oidc_subject'] as Record<string, unknown> | undefined;
  if (oidc?.['use_default'] !== false) delete oidc?.['claims'];

  return {
    ...(Object.keys(policy).length > 0 ? { policy: { actions: policy } as PolicySet } : {}),
    omitted,
  };
}
