/** Which changes close the difference for repository rulesets. */

import { UNREADABLE } from '../../config/sentinels.js';
import { bypassProblems, storeContext, workflowProblems } from '../rules/identity.js';
import {
  describeExistingRuleset,
  describeRuleset,
  describeUpdatedRuleset,
  sameRuleset,
  targetOf,
} from '../rules/rulesets.js';
import { allOf, blockedBy } from '../diagnostics.js';
import type { RuleContext } from '../rules/rulesets.js';
import type {
  BlockedCode,
  ChangeProposal,
  PlanOptions,
  RepoDetail,
  RepoStructure,
  RulesetPolicy,
} from '../../types/index.js';

/** An unknown capability with nothing to probe is the repository's state, not a failed read. */
function capabilityCode({ status, source }: PlanOptions['rulesetCapability']): BlockedCode {
  if (status !== 'unknown') return 'unsupported.plan';
  return source === 'resource-state' ? 'conflict.state' : 'read.failed';
}

export function planRulesets(
  declarations: readonly RulesetPolicy[],
  observed: Pick<RepoStructure, 'rulesets' | 'resolved' | 'movedRepositories'>,
  repo: RepoDetail,
  repository: string,
  options: PlanOptions,
  changes: ChangeProposal[],
): void {
  if (options.rulesetCapability.status !== 'supported' && repo.visibility === 'private') {
    for (const ruleset of declarations) {
      changes.push({
        key: `rulesets.${ruleset.name}`,
        from: null,
        to: describeRuleset(ruleset),
        ...blockedBy(
          capabilityCode(options.rulesetCapability),
          `rulesets cannot be managed on this private repository: ${options.rulesetCapability.reason}`,
        ),
      });
    }
    return;
  }

  const existing = observed.rulesets;
  const context: RuleContext = {
    resolution: observed.resolved ?? new Map(),
    repository,
  };

  for (const declared of declarations) {
    const key = `rulesets.${declared.name}`;

    /**
     * Exactly one target says what a ruleset governs. Neither leaves nothing
     * to match, and two disagree with each other; guessing either way would
     * apply protection to refs nobody named.
     */
    const target = targetOf(declared);
    if (target === null) {
      changes.push({
        key,
        from: null,
        to: declared.name,
        ...blockedBy(
          'declaration.invalid',
          'declare exactly one of target_branches, target_tags or target_pushes, so the refs it governs are not a guess',
        ),
      });
      continue;
    }

    /**
     * A name that did not resolve stops the whole ruleset, not just the actor
     * it names. Sending the rest would create a ruleset that enforces
     * everything it was asked to and lets nobody past — the opposite of the
     * exception somebody was trying to grant.
     */
    const refused = allOf([
      ...bypassProblems(declared, context.resolution, options.ownerKind, target.target),
      ...workflowProblems(
        declared,
        context.resolution,
        context.repository,
        observed.movedRepositories,
      ),
    ]);
    if (refused) {
      changes.push({
        key,
        from: null,
        to: describeRuleset(declared, context),
        ...refused,
      });
      continue;
    }

    if (existing === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: describeRuleset(declared, context),
        ...blockedBy('read.incomplete', 'could not read the existing rulesets'),
      });
      continue;
    }

    const current = existing.find((r) => r.name === declared.name);
    if (!current) {
      changes.push({
        key,
        from: null,
        to: describeRuleset(declared, context),
        payload: {
          ruleset: declared,
          context: storeContext(declared, context.resolution, context.repository),
        },
      });
      continue;
    }
    if (sameRuleset(current, declared, context)) continue;

    changes.push({
      key,
      from: describeExistingRuleset(current, context),
      to: describeUpdatedRuleset(declared, current, context),
      payload: {
        ruleset: declared,
        id: current.id,
        existing: current,
        context: storeContext(declared, context.resolution, context.repository),
      },
    });
  }
}
