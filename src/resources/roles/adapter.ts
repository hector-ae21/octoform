/** Who holds each organisation role. */

import { UNREADABLE } from '../../config/sentinels.js';
import { entryNamed, includesName } from '../../core/names.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { planRoles, refusedForActor } from './plan.js';
import { readOrganizationRoles } from './read.js';
import { adoptRoles } from './adopt.js';
import type {
  ExistingRole,
  ExistingTeam,
  OnReadError,
  OrganizationPolicy,
  ResourceAdapter,
  RunningAccount,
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

/**
 * Read which holder teams the running account is in, for the roles it holds only
 * through teams and that this run could take from one of them, and whether it
 * owns the organization when a change would be refused for that.
 */
async function readActorReach(
  owner: string,
  found: Record<string, ExistingRole>,
  declared: Declared,
  teams: Record<string, ExistingTeam> | undefined,
  account: RunningAccount,
  onError: OnReadError,
): Promise<void> {
  const deletes = Object.values(declared.teams).some((team) => team && team.mode === 'absent');
  const exposed = Object.entries(declared.roles).flatMap(([name, holders]) => {
    const role = entryNamed(found, name)?.[1];
    if (!role?.indirect?.length || !role.teams?.length) return [];
    const wanted = holders || undefined;
    const revokes =
      wanted?.authoritative === true &&
      role.teams.some((slug) => !includesName(wanted.teams ?? [], slug));
    return revokes || deletes ? [{ role, wanted }] : [];
  });
  if (exposed.length === 0) return;
  const actor = await account.login();
  if (actor === undefined) return;

  for (const { role, wanted } of exposed) {
    if (!includesName(role.indirect ?? [], actor)) continue;
    const actorTeams: Record<string, boolean> = {};
    for (const slug of role.teams ?? []) {
      const member = await account.isMember(owner, slug, onError);
      if (member !== undefined) actorTeams[slug] = member;
    }
    role.actorTeams = actorTeams;
    if (refusedForActor(role, actor, wanted, declared.teams, teams)) {
      role.actorOwner = (await account.isOwner(owner, onError)) === true;
    }
  }
}

export const roles: ResourceAdapter<'organization', Declared, Observed, Payload> = {
  id: 'roles',
  adopt: adoptRoles,
  scope: 'organization',
  keys: ['organization.roles.'],
  after: ['teams'],
  requires: [],

  declared: (policy) =>
    policy.roles ? { roles: policy.roles, teams: policy.teams ?? {} } : undefined,

  observe: {
    parts: ['roles', 'teams'],
    async read({ octokit, owner, account, earlier, failed }, declared) {
      const found = await readOrganizationRoles(
        octokit,
        owner,
        Object.keys(declared.roles),
        (error, role) => {
          if (role === undefined) failed?.('organization.roles.', error);
          else {
            failed?.(`organization.roles.${role}.`, error);
            failed?.(`organization.roles.${role}`, error);
          }
        },
      );
      if (found && account) {
        const teams = earlier?.teams as Record<string, ExistingTeam> | undefined;
        await readActorReach(owner, found, declared, teams, account, (error) => {
          failed?.('organization.roles.', error);
          failed?.('organization.teams.', error);
        });
      }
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
