/** Which changes close the difference for the rulesets of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { bypassProblems, storeContext, workflowProblems } from '../rules/identity.js';
import {
  describeExistingRuleset,
  describeRuleset,
  describeUpdatedRuleset,
  sameRuleset,
  targetOf,
} from '../rules/rulesets.js';
import {
  describeExistingRepositories,
  describeRepositories,
  organizationRulesetProblems,
  sameRepositories,
  targetProblems,
  unnamedWorkflows,
} from './model.js';
import { allOf, blockedBy } from '../diagnostics.js';
import type { Draft } from '../drafts.js';
import type { RuleContext } from '../rules/rulesets.js';
import type { OrganizationPolicy, OrganizationState, OwnerKind } from '../../types/index.js';

/**
 * Rulesets the organization aims at repositories it selects.
 *
 * Every one of these is sensitive. A repository ruleset reaches the repository
 * it is on, and somebody looking at that repository can see it; an
 * organization ruleset reaches whatever its condition matches, which includes
 * repositories no configuration names and nobody was reading the plan for.
 */
export function planOrganizationRulesets(
  owner: string,
  ownerKind: OwnerKind,
  observed: OrganizationState | undefined,
  policy: OrganizationPolicy,
  draft: Draft,
): void {
  const existing = observed?.rulesets;
  const context: RuleContext = { resolution: observed?.resolved ?? new Map(), repository: '' };

  for (const declared of policy.rulesets ?? []) {
    const key = `organization.rulesets.${declared.name}`;
    const shown = `${describeRuleset(declared, context)}; ${describeRepositories(declared.repositories ?? {})}`;

    if (ownerKind === 'user') {
      draft(key, null, shown, {
        risk: 'sensitive',
        ...blockedBy(
          'unsupported.owner-kind',
          `"${owner}" is a personal account, which has no rulesets of its own to aim at repositories`,
        ),
      });
      continue;
    }

    /**
     * A name that did not resolve stops the whole ruleset, the same way it
     * does on a repository: sending the rest would create a ruleset that
     * enforces everything it was asked to and lets nobody past.
     */
    const target = targetOf(declared);
    const refused = allOf([
      ...targetProblems(declared),
      ...organizationRulesetProblems(declared),
      ...(target === null
        ? []
        : bypassProblems(declared, context.resolution, ownerKind, target.target)),
      /**
       * Only the workflows that named their repository are looked up here.
       * The ones that did not are already refused above, and asking about a
       * repository called nothing would answer with a message about a name
       * nobody wrote.
       */
      ...(unnamedWorkflows(declared).length > 0
        ? []
        : workflowProblems(
            declared,
            context.resolution,
            context.repository,
            observed?.movedRepositories,
          )),
    ]);
    if (refused) {
      draft(key, null, shown, { risk: 'sensitive', ...refused });
      continue;
    }

    if (existing === undefined) {
      draft(key, UNREADABLE, shown, {
        risk: 'sensitive',
        ...blockedBy('read.incomplete', 'could not read the existing organization rulesets'),
      });
      continue;
    }

    const waitsFor = [
      ...(declared.repositories?.properties ?? []),
      ...(declared.repositories?.exclude_properties ?? []),
    ].map((match) => `organization.properties.${match.name}`);

    const current = existing.find((ruleset) => ruleset.name === declared.name);
    if (!current) {
      draft(key, null, shown, {
        risk: 'sensitive',
        waitsFor,
        payload: {
          ruleset: declared,
          context: storeContext(declared, context.resolution, context.repository),
        },
      });
      continue;
    }

    if (
      sameRuleset(current, declared, context) &&
      sameRepositories(current.repositories, declared.repositories ?? {})
    ) {
      continue;
    }

    draft(
      key,
      `${describeExistingRuleset(current, context)}; ${describeExistingRepositories(current)}`,
      `${describeUpdatedRuleset(declared, current, context)}; ${describeRepositories(declared.repositories ?? {})}`,
      {
        operation: 'update',
        risk: 'sensitive',
        waitsFor,
        payload: {
          ruleset: declared,
          id: current.id,
          existing: current,
          context: storeContext(declared, context.resolution, context.repository),
        },
      },
    );
  }
}
