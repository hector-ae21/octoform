/** The GitHub Actions configuration of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { isManaged } from '../../config/resolve.js';
import { blockedBy } from '../diagnostics.js';
import { applyOrganizationActions } from './apply.js';
import { planOrganizationActions } from './plan.js';
import { readOrganizationActions } from './read.js';
import type { OrganizationActionsPayload } from './apply.js';
import type {
  Observation,
  OrganizationActionsPolicy,
  OrganizationState,
  ResourceAdapter,
} from '../../types/index.js';

type Part = Extract<keyof OrganizationState, `actions${string}`>;

type Observed = Required<Pick<OrganizationState, Part>>;

interface Declared {
  actions: OrganizationActionsPolicy;
  /** Names of the custom properties the same policy defines. */
  properties: string[];
}

/** Whether a value of the policy manages anything. */
function manages(value: unknown): boolean {
  if (!isManaged(value)) return false;
  if (typeof value !== 'object' || Array.isArray(value)) return true;
  return Object.values(value as Record<string, unknown>).some(manages);
}

const PREFIX = 'organization.actions.';

/** Only the keys the policy writes are read and changed. */
export const organizationActions: ResourceAdapter<
  'organization',
  Declared,
  Observed,
  OrganizationActionsPayload
> = {
  id: 'organization_actions',
  scope: 'organization',
  keys: [PREFIX],
  /** The token can carry a property the same run defines. */
  after: ['property_definitions'],
  requires: [
    ...[
      ['repositories', 'enabled_repositories'],
      ['self_hosted_runners.repositories', 'self_hosted_runners.enabled_repositories'],
      ['selected_actions.', 'enabled_repositories'],
      ['selected_actions.', 'allowed_actions'],
    ].map(([dependent = '', requires = '']) => ({
      dependent: `${PREFIX}${dependent}`,
      requires: `${PREFIX}${requires}`,
      because: `GitHub takes it only once ${requires} is set, which was not applied`,
    })),
  ],

  declared: (policy) =>
    policy.actions && manages(policy.actions)
      ? {
          actions: policy.actions,
          properties: Object.keys(policy.properties ?? {}),
        }
      : undefined,

  observe: {
    parts: [
      'actionsEndpoints',
      'actionsRepositories',
      'actionsOidcProperties',
      'actionsRunnerGroups',
      'actionsVariables',
      'actionsSecrets',
      'actionsRepositoryIds',
    ],
    async read({ octokit, owner, failed }, { actions }) {
      const state = await readOrganizationActions(octokit, owner, actions, failed);
      return state as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    const held = Object.fromEntries(
      Object.entries(observed).filter(([, value]) => value !== UNREADABLE),
    ) as OrganizationState;
    const { actions, properties } = declared;
    if (options.ownerKind !== 'user') {
      return planOrganizationActions(actions, held, properties);
    }
    return planOrganizationActions(actions, {}, properties).map((change) => {
      const { payload: _, waitsFor: __, ...rest } = change;
      return {
        ...rest,
        ...blockedBy(
          'unsupported.owner-kind',
          `"${owner}" is a personal account, which has no organization Actions settings`,
        ),
      };
    });
  },

  apply: applyOrganizationActions,
};
