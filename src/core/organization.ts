/**
 * Comparing an organization against its declared policy.
 *
 * Everything else octoform plans belongs to a repository. These settings
 * belong to the account above them, and two of them — the base permission and
 * what members may create — decide things about every repository the
 * organization owns, including the ones no configuration mentions. That is why
 * they are planned and reported like any other change rather than applied by a
 * command of their own: a setting with that reach should never be the one
 * thing nobody saw a diff for.
 *
 * Custom property definitions belong here for the same reason and travel by a
 * different endpoint, so they are planned alongside the settings and applied
 * one at a time. See `resources/property-definitions/plan.ts` for why a definition
 * is read before it is written.
 */

import { planResources } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import type { Change, OrganizationPolicy, OrganizationState, OwnerKind } from '../types/index.js';

/**
 * Compare an organization against its policy.
 *
 * @param owner - The organization login.
 * @param ownerKind - What the login turned out to be.
 * @param observed - The organization as it stands, or nothing if unread.
 * @param policy - The declared organization policy.
 * @param actor - The login this run is authenticated as, when it is known.
 *   Only the membership guards use it, and only to refuse removing it.
 */
export function planOrganization(
  owner: string,
  ownerKind: OwnerKind,
  observed: OrganizationState | undefined,
  policy: OrganizationPolicy | undefined,
  actor?: string,
): Change[] {
  if (!policy) return [];

  return planResources(RESOURCES, 'organization', {
    owner,
    policy,
    target: { owner },
    held: observed ?? {},
    options: { ownerKind, ...(actor === undefined ? {} : { actor }) },
  });
}
