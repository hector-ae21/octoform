/** The workflow execution protection policies of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { adoptActionsPolicies } from '../actions-policies/adopt.js';
import { sendActionsPolicy } from '../actions-policies/apply.js';
import { planActionsPolicies } from '../actions-policies/plan.js';
import { readActionsPolicies, resolveActors } from '../actions-policies/read.js';
import { blockedBy } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import {
  describeRepositories,
  repositoryConditions,
  sameRepositories,
  selectionProblems,
} from '../organization-rulesets/model.js';
import { writtenSelection } from '../organization-rulesets/adopt.js';
import { attempt } from '../outcomes.js';
import type { PolicyPayload } from '../actions-policies/plan.js';
import type { PolicyScope } from '../actions-policies/read.js';
import type {
  ExistingActionsPolicy,
  Observation,
  OrganizationActionsProtectionPolicy,
  OrganizationState,
  ResourceAdapter,
} from '../../types/index.js';

interface Declared {
  policies: OrganizationActionsProtectionPolicy[];
  /** Slugs of the teams the same run declares. */
  teams: string[];
}

type Observed = Pick<OrganizationState, 'workflowPolicies' | 'workflowPolicyActors'>;

type Payload = PolicyPayload<OrganizationActionsProtectionPolicy>;

const PREFIX = 'organization.actions_policies.';

const scopeOf = (org: string): PolicyScope => ({
  route: '/orgs/{org}/actions/policies',
  parameters: { org },
  source: 'Organization',
});

export const organizationActionsPolicies: ResourceAdapter<
  'organization',
  Declared,
  Observed,
  Payload
> = {
  id: 'organization_actions_policies',
  async adopt({ octokit, owner, teamSlugs }) {
    const { policies, omitted } = await adoptActionsPolicies<OrganizationActionsProtectionPolicy>(
      octokit,
      scopeOf(owner),
      'organization.actions_policies',
      teamSlugs,
      (policy, current) => {
        if (current.repositoryIds) {
          return { reason: 'it selects repositories by id, which the configuration cannot write' };
        }
        const repositories = writtenSelection(current.repositories);
        return repositories
          ? { policy: { ...policy, repositories } }
          : { reason: 'it selects repositories in a way the configuration cannot write' };
      },
    );
    return { ...(policies.length > 0 ? { policy: { actions_policies: policies } } : {}), omitted };
  },
  scope: 'organization',
  keys: [PREFIX],
  /** A policy can select repositories by a property and allow a team the same run creates. */
  after: ['property_definitions', 'organization_actions', 'teams'],
  requires: [
    {
      dependent: PREFIX,
      requires: 'organization.properties.',
      because: 'it selects repositories by a property that was not changed',
    },
    {
      dependent: PREFIX,
      requires: 'organization.teams.',
      because: 'it allows a team that was not created',
    },
  ],

  declared(policy) {
    const policies = policy.actions_policies;
    if (!policies?.length) return undefined;
    const teams = Object.entries(policy.teams ?? {}).flatMap(([slug, team]) =>
      team && team.mode !== 'absent' ? [slug] : [],
    );
    return { policies, teams };
  },

  observe: {
    parts: ['workflowPolicies', 'workflowPolicyActors'],
    async read({ octokit, owner, failed }, { policies }) {
      const found = await readActionsPolicies(octokit, scopeOf(owner), policies, (error) =>
        failed?.(PREFIX, error),
      );
      const actors = await resolveActors(octokit, owner, policies, PREFIX, failed);
      const observed: Observation<Observed> = { workflowPolicies: found ?? UNREADABLE };
      if (actors) observed.workflowPolicyActors = actors;
      return observed;
    },
  },

  plan({ declared, observed, owner, options }) {
    const { workflowPolicies: existing, workflowPolicyActors: actors } = observed;
    return drafted<Payload>((draft) => {
      if (options.ownerKind === 'user') {
        for (const policy of declared.policies) {
          draft(`${PREFIX}${policy.name}`, null, describeRepositories(policy.repositories ?? {}), {
            risk: 'sensitive',
            ...blockedBy(
              'unsupported.owner-kind',
              `"${owner}" is a personal account, which has no Actions policies of its own to aim at repositories`,
            ),
          });
        }
        return;
      }
      planActionsPolicies<OrganizationActionsProtectionPolicy>(
        {
          prefix: PREFIX,
          declared: declared.policies,
          existing: existing === UNREADABLE ? undefined : existing,
          resolution: actors === UNREADABLE || actors === undefined ? new Map() : actors,
          ownerKind: options.ownerKind,
          subject: 'organization Actions policies',
          declaredTeams: declared.teams,
          selection: {
            problems: (policy) => selectionProblems(policy.repositories),
            describe: (policy) => describeRepositories(policy.repositories ?? {}),
            describeExisting: describeStoredSelection,
            same: (current, policy) =>
              sameRepositories(current.repositories, policy.repositories ?? {}),
            waitsFor: (policy) =>
              [
                ...(policy.repositories?.properties ?? []),
                ...(policy.repositories?.exclude_properties ?? []),
              ].map((match) => `organization.properties.${match.name}`),
          },
        },
        draft,
      );
    });
  },

  async apply({ octokit, owner }, changes) {
    const outcomes = [];
    for (const change of changes) {
      const { payload } = change;
      outcomes.push(
        await attempt(change, () =>
          sendActionsPolicy(
            octokit,
            owner,
            scopeOf(owner),
            payload,
            payload && repositoryConditions(payload.policy.repositories ?? {}),
          ),
        ),
      );
    }
    return outcomes;
  },
};

function describeStoredSelection(current: ExistingActionsPolicy): string {
  if (current.repositories) return describeRepositories(current.repositories);
  return current.repositoryIds
    ? `repositories by id: ${current.repositoryIds.join(', ')}`
    : 'no repository condition';
}
