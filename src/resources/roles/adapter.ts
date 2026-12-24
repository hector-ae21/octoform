/** Who holds each organisation role. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { planRoles } from './plan.js';
import { readOrganizationRoles } from './read.js';
import type {
  ExistingRole,
  ExistingTeam,
  OrganizationPolicy,
  ResourceAdapter,
} from '../../types/index.js';

interface Declared {
  roles: NonNullable<OrganizationPolicy['roles']>;
  /** The teams the same policy declares, which a grant may have to wait for. */
  teams: NonNullable<OrganizationPolicy['teams']>;
}

interface Observed {
  roles?: Record<string, ExistingRole>;
  /** Read by the teams family, and used to address a team by its slug. */
  teams?: Record<string, ExistingTeam>;
}

interface Payload {
  role: number;
  kind: 'users' | 'teams';
  name: string;
  remove?: boolean;
}

export const roles: ResourceAdapter<'organization', Declared, Observed, Payload> = {
  id: 'roles',
  scope: 'organization',
  keys: ['organization.roles.'],
  after: ['teams'],
  requires: [],

  declared: (policy) =>
    policy.roles ? { roles: policy.roles, teams: policy.teams ?? {} } : undefined,

  observe: {
    parts: ['roles', 'teams'],
    async read({ octokit, owner }, declared) {
      const found = await readOrganizationRoles(octokit, owner, Object.keys(declared.roles));
      return { roles: found ?? UNREADABLE };
    },
  },

  plan({ declared, observed, owner, options }) {
    const state = {
      ...(observed.roles === UNREADABLE ? {} : { roles: observed.roles }),
      ...(observed.teams === UNREADABLE ? {} : { teams: observed.teams }),
    };
    return drafted<Payload>((draft) =>
      planRoles(owner, options.ownerKind, state, declared, options.actor, draft),
    );
  },

  async apply({ octokit, owner }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const { payload } = change;
          if (!payload) throw new Error('no role holder to change');

          /**
           * One holder of one organisation role. The endpoint takes the role's
           * id, which the role listing is what turns the declared name into.
           */
          if (payload.kind === undefined || payload.name === undefined) {
            throw new Error('no role holder to change');
          }
          const route =
            payload.kind === 'users'
              ? '/orgs/{org}/organization-roles/users/{username}/{role_id}'
              : '/orgs/{org}/organization-roles/teams/{team_slug}/{role_id}';
          const target = {
            org: owner,
            role_id: payload.role,
            ...(payload.kind === 'users'
              ? { username: payload.name }
              : { team_slug: payload.name }),
          };
          const verb: string = `${payload.remove ? 'DELETE' : 'PUT'} ${route}`;
          await octokit.request(verb, target);
        }),
      );
    }
    return outcomes;
  },
};
