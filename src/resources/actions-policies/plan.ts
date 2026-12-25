/** Which changes close the difference for the declared Actions policies of one scope. */

import { UNREADABLE } from '../../config/sentinels.js';
import { findName } from '../../core/names.js';
import { allOf, blockedBy } from '../diagnostics.js';
import { identityKey, lookupProblem } from '../rules/identity.js';
import {
  actorNames,
  describeDeclared,
  describeExisting,
  describeUpdated,
  samePolicy,
  workflowPaths,
} from './model.js';
import type { Draft } from '../drafts.js';
import type {
  ActionsProtectionPolicy,
  Blocked,
  ExistingActionsPolicy,
  OwnerKind,
  Resolution,
} from '../../types/index.js';

/** What a change of an Actions policy carries. */
export interface PolicyPayload<P extends ActionsProtectionPolicy = ActionsProtectionPolicy> {
  policy: P;
  id?: number;
  existing?: ExistingActionsPolicy;
  /** Ids of the actors looked up while reading, keyed by kind and name. */
  actors: Record<string, number>;
}

/** What differs between the policies of a repository and those of an organization. */
export interface PolicyPlan<P extends ActionsProtectionPolicy> {
  /** The key prefix of the policies. */
  prefix: string;
  declared: readonly P[];
  existing: readonly ExistingActionsPolicy[] | undefined;
  resolution: Resolution;
  ownerKind: OwnerKind;
  /** What the existing policies are called when they cannot be read. */
  subject: string;
  /** Slugs of the teams the same run declares. */
  declaredTeams?: readonly string[];
  /** The part of a declaration that only an organization policy has. */
  selection?: {
    problems: (policy: P) => Blocked[];
    describe: (policy: P) => string;
    describeExisting: (current: ExistingActionsPolicy) => string;
    same: (current: ExistingActionsPolicy, policy: P) => boolean;
    waitsFor: (policy: P) => string[];
  };
}

/**
 * Propose the creation or update of each declared policy that differs. Every
 * proposal is sensitive, since it changes what may run a workflow.
 */
export function planActionsPolicies<P extends ActionsProtectionPolicy>(
  plan: PolicyPlan<P>,
  draft: Draft,
): void {
  const { prefix, existing, resolution, selection } = plan;
  const risk = 'sensitive';
  const followedBy = (text: string, more: string | undefined): string =>
    more === undefined ? text : `${text}; ${more}`;

  for (const policy of plan.declared) {
    const key = `${prefix}${policy.name}`;
    const current = existing?.find(({ name }) => name === policy.name);
    const shown = followedBy(describeDeclared(policy), selection?.describe(policy));
    const pending = pendingTeams(plan, policy);
    const refused = allOf([
      ...(selection?.problems(policy) ?? []),
      ...pathProblems(policy, current),
      ...actorProblems(plan, policy, pending),
    ]);
    if (refused) {
      draft(key, null, shown, { risk, ...refused });
      continue;
    }

    if (existing === undefined) {
      draft(key, UNREADABLE, shown, {
        risk,
        ...blockedBy('read.incomplete', `could not read the existing ${plan.subject}`),
      });
      continue;
    }

    if (
      current &&
      samePolicy(current, policy, resolution) &&
      (selection?.same(current, policy) ?? true)
    ) {
      continue;
    }

    const waitsFor = [
      ...(selection?.waitsFor(policy) ?? []),
      ...pending.map((slug) => `organization.teams.${slug}`),
    ];
    const actors = Object.fromEntries(
      actorNames([policy]).flatMap((resolvable) => {
        const name = identityKey(resolvable);
        const id = resolution.get(name);
        return typeof id === 'number' ? [[name, id] as const] : [];
      }),
    );

    if (!current) {
      draft<PolicyPayload<P>>(key, null, shown, { risk, waitsFor, payload: { policy, actors } });
      continue;
    }

    draft<PolicyPayload<P>>(
      key,
      followedBy(describeExisting(current, resolution), selection?.describeExisting(current)),
      followedBy(describeUpdated(policy, current, resolution), selection?.describe(policy)),
      {
        operation: 'update',
        risk,
        waitsFor,
        payload: { policy, id: current.id, existing: current, actors },
      },
    );
  }
}

/** The declared slugs of the named teams that do not exist yet. */
function pendingTeams<P extends ActionsProtectionPolicy>(plan: PolicyPlan<P>, policy: P): string[] {
  if (plan.ownerKind === 'user') return [];
  return actorNames([policy]).flatMap((resolvable) => {
    if (resolvable.kind !== 'team') return [];
    if (plan.resolution.get(identityKey(resolvable)) !== null) return [];
    const slug = findName(plan.declaredTeams ?? [], resolvable.name);
    return slug === undefined ? [] : [slug];
  });
}

function actorProblems<P extends ActionsProtectionPolicy>(
  plan: PolicyPlan<P>,
  policy: P,
  pending: readonly string[],
): Blocked[] {
  return actorNames([policy]).flatMap((resolvable): Blocked[] => {
    const { kind, name } = resolvable;
    if (kind === 'team' && plan.ownerKind === 'user') {
      return [
        blockedBy(
          'unsupported.owner-kind',
          `there are no teams on a personal repository, so "${name}" cannot be an allowed actor`,
        ),
      ];
    }
    if (kind === 'team' && findName(pending, name) !== undefined) return [];
    const problem = lookupProblem(resolvable, plan.resolution);
    return problem ? [problem] : [];
  });
}

/** GitHub refuses a path condition that neither includes nor excludes anything. */
function pathProblems(
  policy: ActionsProtectionPolicy,
  current: ExistingActionsPolicy | undefined,
): Blocked[] {
  const paths = workflowPaths(policy, current);
  return paths && paths.include.length === 0 && paths.exclude.length === 0
    ? [
        blockedBy(
          'declaration.invalid',
          'declare at least one pattern in workflows or exclude_workflows: GitHub refuses an empty path condition',
        ),
      ]
    : [];
}
