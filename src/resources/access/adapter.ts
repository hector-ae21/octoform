/** Who may work on a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { REVOKED } from '../../core/access.js';
import { attempt } from '../outcomes.js';
import { sendCollaborator, sendTeam } from './apply.js';
import { planCollaborators, planTeamAccess } from './plan.js';
import { listCollaborators, listInvitations, listRepositoryTeams } from './read.js';
import type { AccessPayload } from './apply.js';
import type {
  AccessPolicy,
  ChangeProposal,
  Observation,
  RepoStructure,
  ResourceAdapter,
} from '../../types/index.js';

type Observed = Pick<RepoStructure, 'collaborators' | 'invitations' | 'teamAccess'>;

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
  scope: 'repository',
  keys: ['access.'],
  after: [],
  requires: [],

  declared: (policy) => (policy.access?.users || policy.access?.teams ? policy.access : undefined),

  observe: {
    parts: ['collaborators', 'invitations', 'teamAccess'],
    async read({ octokit, owner, repo }, declared) {
      const observed: Observation<Observed> = {};
      if (declared.users) {
        observed.collaborators = (await listCollaborators(octokit, owner, repo.name)) ?? UNREADABLE;
        observed.invitations = (await listInvitations(octokit, owner, repo.name)) ?? UNREADABLE;
      }
      if (declared.teams) {
        observed.teamAccess = (await listRepositoryTeams(octokit, owner, repo.name)) ?? UNREADABLE;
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
      planTeamAccess(declared.teams, readable(observed.teamAccess), options, changes);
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
