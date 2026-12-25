/**
 * Teams and the people on them, one family because their changes are written
 * interleaved: a membership follows the team it is on.
 */

import { UNREADABLE } from '../../config/sentinels.js';
import { entryNamed, includesName } from '../../core/names.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { planTeams } from './plan.js';
import { readOwners, readTeamMembers, readTeams } from './read.js';
import { adoptTeams } from './adopt.js';
import type {
  ExistingRole,
  ExistingTeam,
  OrganizationPolicy,
  ResourceAdapter,
} from '../../types/index.js';

type Declared = NonNullable<OrganizationPolicy['teams']>;

interface Observed {
  teams: Record<string, ExistingTeam>;
  owners?: string[];
  /** Read by the roles family, and used before a team is deleted. */
  roles?: Record<string, ExistingRole>;
}

interface Payload {
  team?: string;
  body?: Record<string, unknown>;
  remove?: boolean;
  login?: string;
  role?: string;
}

/** Whether GitHub refused a team because another one holds its name. */
function isNameTaken(error: unknown): boolean {
  const { status, response } = error as {
    status?: number;
    response?: { data?: { errors?: Array<{ resource?: string; message?: string }> } };
  };
  if (status !== 422) return false;
  return (response?.data?.errors ?? []).some(
    (entry) => entry.resource === 'Team' && /name must be unique/iu.test(entry.message ?? ''),
  );
}

/**
 * The failure of a team creation, explained when the name is taken. The team was
 * planned as new, so the one holding the name was not in the listing.
 */
function explainedCreation(error: unknown): unknown {
  if (!isNameTaken(error)) return error;
  const said = (error as Error).message;
  return Object.assign(
    new Error(
      `a team with that name exists and this token cannot see it, perhaps because it is secret; use a token of an organization owner (GitHub: ${said})`,
    ),
    { status: 422 },
  );
}

export const teams: ResourceAdapter<'organization', Declared, Observed, Payload> = {
  id: 'teams',
  adopt: adoptTeams,
  scope: 'organization',
  keys: ['organization.teams.', 'organization.membership.'],
  after: [],
  requires: [],

  declared: (policy) => policy.teams || undefined,

  observe: {
    parts: ['teams', 'owners', 'roles'],
    async read({ octokit, owner, failed }, declared) {
      const found = await readTeams(octokit, owner, (error) =>
        failed?.('organization.teams.', error),
      );
      /**
       * Who is on a team is only read for the teams whose policy asks about it,
       * and only for the ones that already exist. It costs several requests
       * each, and a file that declares a team's name and nothing about its
       * people has not asked a question that needs answering.
       */
      let ownerAsMember = false;
      for (const [slug, team] of Object.entries(declared)) {
        if (!team || team.membership === undefined) continue;
        /** A team about to be renamed is still found under its old slug. */
        const held = [slug, ...(team.rename_from ?? [])]
          .map((name) => entryNamed(found, name)?.[1])
          .find((entry) => entry !== undefined);
        if (held === undefined) continue;
        held.members = await readTeamMembers(octokit, owner, held.slug, (error) => {
          failed?.(`organization.membership.${held.slug}.`, error);
          failed?.(`organization.membership.${held.slug}`, error);
        });
        const maintainers = Object.entries({
          ...held.members?.pending,
          ...held.members?.active,
        }).flatMap(([login, role]) => (role === 'maintainer' ? [login] : []));
        ownerAsMember ||= (team.membership.members ?? []).some((login) =>
          includesName(maintainers, login),
        );
      }
      /** Owners are reported as maintainers, so only then is it worth knowing who they are. */
      const owners = ownerAsMember ? await readOwners(octokit, owner) : undefined;
      return { teams: found ?? UNREADABLE, ...(owners ? { owners } : {}) };
    },
  },

  plan({ declared, observed, owner, options }) {
    const existing = observed.teams;
    return drafted<Payload>((draft) =>
      planTeams(
        owner,
        options.ownerKind,
        existing === UNREADABLE ? undefined : existing,
        { teams: declared },
        {
          actor: options.actor,
          ...(observed.owners === UNREADABLE ? {} : { owners: observed.owners }),
          ...(observed.roles === UNREADABLE ? {} : { roles: observed.roles }),
        },
        draft,
      ),
    );
  },

  async apply({ octokit, owner }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const { payload } = change;
          if (!payload) throw new Error('no team to change');

          if (payload.team === undefined) throw new Error('no team to change');

          /**
           * One person on one team. The same endpoint adds, promotes and demotes;
           * for somebody who is not an organisation member yet it sends an email
           * invitation instead, which is why the plan counts a pending
           * invitation as already asked.
           */
          if (payload.login !== undefined) {
            const target = { org: owner, team_slug: payload.team, username: payload.login };
            if (payload.remove) {
              await octokit.request(
                'DELETE /orgs/{org}/teams/{team_slug}/memberships/{username}',
                target,
              );
              return;
            }
            const put: string = 'PUT /orgs/{org}/teams/{team_slug}/memberships/{username}';
            await octokit.request(put, { ...target, role: payload.role });
            return;
          }

          if (payload.remove) {
            await octokit.request('DELETE /orgs/{org}/teams/{team_slug}', {
              org: owner,
              team_slug: payload.team,
            });
            return;
          }
          if (change.operation === 'create') {
            const create: string = 'POST /orgs/{org}/teams';
            try {
              await octokit.request(create, { org: owner, ...(payload.body ?? {}) });
            } catch (error) {
              throw explainedCreation(error);
            }
            return;
          }
          const update: string = 'PATCH /orgs/{org}/teams/{team_slug}';
          await octokit.request(update, {
            org: owner,
            team_slug: payload.team,
            ...(payload.body ?? {}),
          });
        }),
      );
    }
    return outcomes;
  },
};
