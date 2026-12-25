/** Which changes close the difference for classic branch protection. */

import { UNREADABLE } from '../../config/sentinels.js';
import { describeProtection, mergedProtection, sameProtection } from './branch-model.js';
import { blockedBy } from '../diagnostics.js';
import type { BranchProtectionPolicy, ChangeProposal, RepoStructure } from '../../types/index.js';

/**
 * Classic branch protection, one entry per branch.
 *
 * Protection is never removed here: a branch the policy stops mentioning keeps
 * whatever it has. Taking protection off a branch because a line was deleted
 * from a file is not a change anybody asked for.
 *
 * @param renamedTo - The name the default branch is declared to have. An ensured
 *   branch of that name is brought by the rename, so its protection waits for it.
 */
export function planBranchProtection(
  declarations: readonly BranchProtectionPolicy[],
  existing: RepoStructure['branchProtection'],
  ensured: readonly string[],
  changes: ChangeProposal[],
  renamedTo?: string,
): void {
  for (const declared of declarations) {
    const key = `branch_protection.${declared.branch}`;
    if (existing === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: describeProtection(declared),
        ...blockedBy('read.incomplete', 'could not read the current branch protection'),
      });
      continue;
    }

    const created = existing[declared.branch] === undefined && ensured.includes(declared.branch);
    const current = created ? null : existing[declared.branch];
    if (current === undefined) {
      changes.push({
        key,
        from: null,
        to: describeProtection(declared),
        ...blockedBy(
          'reference.not-found',
          `there is no branch called "${declared.branch}" to protect`,
        ),
      });
      continue;
    }
    if (sameProtection(current, declared)) continue;

    changes.push({
      key,
      from: current === null ? null : describeProtection(current),
      to: describeProtection(current === null ? declared : mergedProtection(declared, current)),
      payload: { protection: declared, existing: current },
      ...(created
        ? {
            waitsFor: [`ensure_branches.${declared.branch}`],
            guardedBy: [
              `ensure_branches.${declared.branch}`,
              ...(declared.branch === renamedTo ? ['default_branch.name'] : []),
            ],
          }
        : {}),
    });
  }
}
