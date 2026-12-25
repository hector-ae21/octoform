/** The Dependabot configuration of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { blockedForPersonalAccount, manages } from '../organization-family.js';
import { applyOrganizationDependabot } from './apply.js';
import { planOrganizationDependabot } from './plan.js';
import { readOrganizationDependabot } from './read.js';
import type { OrganizationDependabotPayload } from './apply.js';
import type {
  Observation,
  OrganizationDependabotPolicy,
  OrganizationState,
  ResourceAdapter,
} from '../../types/index.js';

type Part = Extract<keyof OrganizationState, `dependabot${string}`>;

type Observed = Required<Pick<OrganizationState, Part>>;

/** Only the keys the policy writes are read and changed. */
export const organizationDependabot: ResourceAdapter<
  'organization',
  OrganizationDependabotPolicy,
  Observed,
  OrganizationDependabotPayload
> = {
  id: 'organization_dependabot',
  scope: 'organization',
  keys: ['organization.dependabot.'],
  after: [],
  requires: [],

  declared: ({ dependabot }) => (dependabot && manages(dependabot) ? dependabot : undefined),

  observe: {
    parts: ['dependabotAccess', 'dependabotSecrets', 'dependabotRepositoryIds'],
    async read({ octokit, owner, failed }, declared) {
      const state = await readOrganizationDependabot(octokit, owner, declared, failed);
      return state as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind === 'user') {
      return blockedForPersonalAccount(
        planOrganizationDependabot(declared, {}),
        owner,
        'Dependabot',
      );
    }
    const held = Object.fromEntries(
      Object.entries(observed).filter(([, value]) => value !== UNREADABLE),
    ) as OrganizationState;
    return planOrganizationDependabot(declared, held);
  },

  apply: applyOrganizationDependabot,
};
