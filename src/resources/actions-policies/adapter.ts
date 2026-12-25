/** The workflow execution protection policies of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { adoptActionsPolicies } from './adopt.js';
import { sendActionsPolicy } from './apply.js';
import { planActionsPolicies } from './plan.js';
import { readActionsPolicies, resolveActors } from './read.js';
import type { PolicyPayload } from './plan.js';
import type { PolicyScope } from './read.js';
import type {
  ActionsProtectionPolicy,
  Observation,
  RepoStructure,
  ResourceAdapter,
} from '../../types/index.js';

type Observed = Pick<RepoStructure, 'workflowPolicies' | 'workflowPolicyActors'>;

const PREFIX = 'actions_policies.';

const scopeOf = (owner: string, repo: string): PolicyScope => ({
  route: '/repos/{owner}/{repo}/actions/policies',
  parameters: { owner, repo },
  source: 'Repository',
});

export const actionsPolicies: ResourceAdapter<
  'repository',
  ActionsProtectionPolicy[],
  Observed,
  PolicyPayload
> = {
  id: 'actions_policies',
  async adopt({ octokit, owner, repo, teamSlugs }) {
    const { policies, omitted } = await adoptActionsPolicies(
      octokit,
      scopeOf(owner, repo.name),
      'actions_policies',
      teamSlugs,
      (policy) => ({ policy }),
    );
    return { ...(policies.length > 0 ? { policy: { actions_policies: policies } } : {}), omitted };
  },
  scope: 'repository',
  keys: [PREFIX],
  after: ['actions'],
  requires: [],

  declared: (policy) => (policy.actions_policies?.length ? policy.actions_policies : undefined),

  observe: {
    parts: ['workflowPolicies', 'workflowPolicyActors'],
    async read({ octokit, owner, repo, failed }, declared) {
      const found = await readActionsPolicies(
        octokit,
        scopeOf(owner, repo.name),
        declared,
        (error) => failed?.(PREFIX, error),
      );
      const actors = await resolveActors(octokit, owner, declared, PREFIX, failed);
      const observed: Observation<Observed> = { workflowPolicies: found ?? UNREADABLE };
      if (actors) observed.workflowPolicyActors = actors;
      return observed;
    },
  },

  plan({ declared, observed, options }) {
    const { workflowPolicies: existing, workflowPolicyActors: actors } = observed;
    return drafted<PolicyPayload>((draft) =>
      planActionsPolicies(
        {
          prefix: PREFIX,
          declared,
          existing: existing === UNREADABLE ? undefined : existing,
          resolution: actors === UNREADABLE || actors === undefined ? new Map() : actors,
          ownerKind: options.ownerKind,
          subject: 'Actions policies',
        },
        draft,
      ),
    );
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, () =>
          sendActionsPolicy(octokit, owner, scopeOf(owner, repo), change.payload),
        ),
      );
    }
    return outcomes;
  },
};
