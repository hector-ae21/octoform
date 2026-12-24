/** Sending the Dependabot configuration of an organization. */

import type { Octokit } from '@octokit/rest';
import { applyOrganizationChanges } from '../organization-family.js';
import { DEPENDABOT_SECRETS } from '../organization-secrets.js';
import { ACCESS_PATH, DEFAULT_LEVEL_PATH } from './endpoints.js';
import type {
  ChangeOutcome,
  OrganizationSecretPayload,
  PlannedChange,
  ResourceScopes,
} from '../../types/index.js';

/** Where a change to the repository access is written. */
type AccessPayload =
  | { kind: 'defaultLevel'; level: 'public' | 'internal' }
  | { kind: 'access'; add: number[]; remove: number[] };

/** Where a change to an organization's Dependabot configuration is written. */
export type OrganizationDependabotPayload = AccessPayload | OrganizationSecretPayload;

/** One request for each change. */
export function applyOrganizationDependabot(
  context: ResourceScopes['organization']['write'],
  changes: ReadonlyArray<PlannedChange<OrganizationDependabotPayload>>,
): Promise<ChangeOutcome[]> {
  return applyOrganizationChanges<AccessPayload>(context, changes, {
    store: DEPENDABOT_SECRETS,
    send,
  });
}

async function send(octokit: Octokit, org: string, payload: AccessPayload): Promise<void> {
  /** The routes are held in variables so their typing does not fix the body's shape here. */
  const request = (route: string, parameters: Record<string, unknown>): Promise<unknown> =>
    octokit.request(route, { org, ...parameters });

  if (payload.kind === 'defaultLevel') {
    await request(`PUT ${DEFAULT_LEVEL_PATH}`, { default_level: payload.level });
    return;
  }
  await request(`PATCH ${ACCESS_PATH}`, {
    repository_ids_to_add: payload.add,
    repository_ids_to_remove: payload.remove,
  });
}
