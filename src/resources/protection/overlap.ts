/** One branch governed by classic protection and by a ruleset at once. */

import { blockedBy } from '../diagnostics.js';
import { coversBranch, targetOf } from '../rules/rulesets.js';
import type { BranchProtectionPolicy, ChangeProposal, RulesetPolicy } from '../../types/index.js';

/**
 * Refuse to govern one branch through both classic protection and a ruleset.
 *
 * GitHub applies both, and the stricter of the two wins per rule, so the
 * effective protection is neither of the two things the file says. Worse, each
 * run would report the half it is looking at as correct. Both sides are
 * blocked rather than one, because there is no basis for deciding which of the
 * two the author meant.
 *
 * A disabled ruleset enforces nothing, and a branch it excludes is not one it
 * governs, so neither is a conflict.
 */
export function refuseOverlappingProtection(
  declared: { branch_protection?: BranchProtectionPolicy[]; rulesets?: RulesetPolicy[] },
  defaultBranch: string,
  changes: ChangeProposal[],
): void {
  if (!declared.branch_protection?.length || !declared.rulesets?.length) return;

  for (const protection of declared.branch_protection) {
    for (const ruleset of declared.rulesets) {
      const target = targetOf(ruleset);
      if (target?.target !== 'branch') continue;
      if (ruleset.enforcement === 'disabled') continue;
      if (!coversBranch(target.include, protection.branch, defaultBranch)) continue;
      if (coversBranch(ruleset.exclude ?? [], protection.branch, defaultBranch)) continue;

      const contested = `also governs "${protection.branch}"; GitHub applies both and the stricter wins per rule, so neither block describes what is enforced`;
      block(
        changes,
        `branch_protection.${protection.branch}`,
        `the ruleset "${ruleset.name}" ${contested}`,
      );
      block(changes, `rulesets.${ruleset.name}`, `branch_protection ${contested}`);
    }
  }
}

/**
 * Mark a change blocked, recording the refusal even when nothing was planned
 * for that key.
 *
 * A ruleset that already matches produces no change, and a conflict that only
 * showed up when something happened to differ would be a conflict nobody was
 * told about on the runs where it mattered least.
 */
function block(changes: ChangeProposal[], key: string, reason: string): void {
  const planned = changes.find((change) => change.key === key);
  if (planned) {
    Object.assign(planned, blockedBy('declaration.invalid', reason));
    return;
  }
  changes.push({
    key,
    from: null,
    to: 'left as it is',
    ...blockedBy('declaration.invalid', reason),
  });
}
