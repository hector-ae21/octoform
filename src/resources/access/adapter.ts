/** Who may work on a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { sameName } from '../../core/names.js';
import { REVOKED } from './levels.js';
import { attempt } from '../outcomes.js';
import { sendCollaborator, sendTeam } from './apply.js';
import { planCollaborators, planTeamAccess, teamsCostingReach } from './plan.js';
import { listCollaborators, listInvitations, listRepositoryTeams, readTeamReach } from './read.js';
import { adoptAccess } from './adopt.js';
import type { AccessPayload } from './apply.js';
import type {
  AccessPolicy,
  ChangeProposal,
  Observation,
  RepoStructure,
  ResourceAdapter,
  RunningAccount,
} from '../../types/index.js';

type Observed = Pick<
  RepoStructure,
  'collaborators' | 'invitations' | 'teamAccess' | 'inheritedTeamAccess' | 'teamReach'
>;

/**
 * Who may work on the repository.
 *
 * Only the logins and slugs the policy names are considered. Somebody with
 * access nobody wrote down is not a difference to correct, which is why
 * revoking is spelled `none` rather than expressed by leaving a line out — the
 * alternative would make deleting a line from a file silently remove somebody's
 * access, and make an incomplete file look like a complete one.
 */
export const access: ResourceAdapter<'repository', AccessPolicy, Observed, AccessPayload> = {
  id: 'access',
  adopt: adoptAccess,
  scope: 'repository',
  keys: ['access.'],
  after: [],
  requires: [
    {
      dependent: 'access.teams.',
      requires: 'organization.teams.',
      because: 'it grants access to a team that was not created or renamed',
      applies: (team) => {
        const current = (team.payload as { team?: string } | undefined)?.team;
        return (
          team.operation === 'create' ||
          (current !== undefined && !sameName(team.key, `organization.teams.${current}`))
        );
      },
    },
  ],

  declared: (policy) => (policy.access?.users || policy.access?.teams ? policy.access : undefined),

  observe: {
    parts: ['collaborators', 'invitations', 'teamAccess', 'inheritedTeamAccess', 'teamReach'],
    async read({ octokit, owner, repo, account, failed }, declared) {
      const observed: Observation<Observed> = {};
      const users = (error: unknown): void => failed?.('access.users.', error);
      const reached = (error: unknown): void => failed?.('access.teams.', error);
      if (declared.users) {
        observed.collaborators =
          (await listCollaborators(octokit, owner, repo.name, users)) ?? UNREADABLE;
        observed.invitations =
          (await listInvitations(octokit, owner, repo.name, users)) ?? UNREADABLE;
      }
      if (declared.teams) {
        const teams = await listRepositoryTeams(octokit, owner, repo.name, reached);
        observed.teamAccess = teams?.levels ?? UNREADABLE;
        if (teams) observed.inheritedTeamAccess = teams.inherited;
        const slugs = teams
          ? teamsCostingReach(declared.teams, teams.levels, teams.admins, teams.inherited)
          : [];
        if (teams && slugs.length > 0 && (await account?.login()) !== undefined) {
          observed.teamReach = await readTeamReach(
            octokit,
            owner,
            repo.name,
            slugs,
            teams.admins.filter((slug) => !slugs.includes(slug)),
            account as RunningAccount,
            observed.collaborators === UNREADABLE ? undefined : observed.collaborators,
            reached,
          );
        }
      }
      return observed;
    },
  },

  plan({ declared, observed, options }) {
    const readable = <T>(value: T | typeof UNREADABLE): T | undefined =>
      value === UNREADABLE ? undefined : value;
    const changes: ChangeProposal[] = [];
    if (declared.users) {
      planCollaborators(
        declared.users,
        readable(observed.collaborators),
        readable(observed.invitations),
        options,
        changes,
      );
    }
    if (declared.teams) {
      planTeamAccess(
        declared.teams,
        readable(observed.teamAccess),
        readable(observed.teamReach),
        readable(observed.inheritedTeamAccess),
        options,
        changes,
      );
    }
    return (changes as Array<ChangeProposal<AccessPayload>>).map((change) => ({
      ...change,
      operation: change.to === REVOKED ? ('detach' as const) : ('attach' as const),
      risk: change.to === REVOKED ? ('destructive' as const) : ('sensitive' as const),
    }));
  },

  async apply(context, changes) {
    const outcomes = [];
    for (const change of changes) {
      const send = change.key.startsWith('access.users.') ? sendCollaborator : sendTeam;
      outcomes.push(await attempt(change, () => send(context, change)));
    }
    return outcomes;
  },
};
