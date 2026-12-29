/**
 * The security configurations, immutable releases, pattern settings and AI
 * scans of an organization.
 */

import { UNREADABLE } from '../../config/sentinels.js';
import { blockedForPersonalAccount, manages } from '../organization-family.js';
import { adoptOrganizationSecurity } from './adopt.js';
import { applyOrganizationSecurity } from './apply.js';
import { PREFIX } from './endpoints.js';
import { planOrganizationSecurity } from './plan.js';
import { readOrganizationSecurity } from './read.js';
import type {
  Observation,
  OrganizationSecurityPayload,
  OrganizationSecurityPolicy,
  OrganizationState,
  ResourceAdapter,
} from '../../types/index.js';

type Part =
  | 'securityConfigurations'
  | 'securityDefaults'
  | 'securityAttachments'
  | 'securityRepositoryIds'
  | 'immutableReleases'
  | 'pushPatterns'
  | 'securityAiScan';

type Observed = Required<Pick<OrganizationState, Part>>;

/** A configuration or pattern the policy does not name is left alone. */
export const organizationSecurity: ResourceAdapter<
  'organization',
  OrganizationSecurityPolicy,
  Observed,
  OrganizationSecurityPayload
> = {
  id: 'organization_security',
  adopt: adoptOrganizationSecurity,
  scope: 'organization',
  keys: [PREFIX],
  after: [],
  requires: [],

  declared: ({ security }) => (security && manages(security) ? security : undefined),

  observe: {
    parts: [
      'securityConfigurations',
      'securityDefaults',
      'securityAttachments',
      'securityRepositoryIds',
      'immutableReleases',
      'pushPatterns',
      'securityAiScan',
    ],
    async read({ octokit, owner, failed }, declared) {
      const state = await readOrganizationSecurity(octokit, owner, declared, failed);
      return state as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind === 'user') {
      return blockedForPersonalAccount(planOrganizationSecurity(declared, {}), owner, 'security');
    }
    const held = Object.fromEntries(
      Object.entries(observed).filter(([, value]) => value !== UNREADABLE),
    ) as OrganizationState;
    return planOrganizationSecurity(declared, held);
  },

  apply: applyOrganizationSecurity,
};
