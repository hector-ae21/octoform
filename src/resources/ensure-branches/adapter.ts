/** The branches a repository has to have. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { attempt } from '../outcomes.js';
import { probe } from '../reads.js';
import { blockedBy } from '../diagnostics.js';
import type { ChangeProposal, ResourceAdapter } from '../../types/index.js';

interface Declared {
  branches: string[];
  /** The name the default branch is declared to have. */
  renamedTo?: string;
}

interface Observed {
  branches: Record<string, boolean>;
}

interface Payload {
  branch: string;
  from: string;
}

/**
 * `ensure_branches` guarantees a branch exists; it never deletes one, and it
 * never touches a branch's contents. A branch that already exists is left
 * exactly as it is, whatever it points at.
 *
 * The name the default branch is declared to have is not created: renaming the
 * default branch is what brings it, and when that is blocked the block says why.
 * The other branches start from that name, so they are blocked with the rename
 * unless a branch of the name is known to exist.
 */
export const ensureBranches: ResourceAdapter<'repository', Declared, Observed, Payload> = {
  id: 'ensure_branches',
  scope: 'repository',
  keys: ['ensure_branches.'],
  after: [],
  requires: [
    {
      dependent: 'ensure_branches.',
      requires: 'default_branch.name',
      because: 'it branches from the default branch, which was not renamed',
    },
  ],

  declared(policy) {
    if (!policy.ensure_branches?.length) return undefined;
    const name = policy.default_branch?.name;
    return {
      branches: policy.ensure_branches,
      ...(isManaged(name) ? { renamedTo: name } : {}),
    };
  },

  observe: {
    parts: ['branches'],
    async read({ octokit, owner, repo, failed }, declared) {
      const entries = await Promise.all(
        declared.branches.map(async (branch) => {
          const exists = await probe(
            octokit,
            'GET /repos/{owner}/{repo}/branches/{branch}',
            owner,
            repo.name,
            { branch },
            (error) => failed?.('ensure_branches.', error),
          );
          return [branch, exists] as const;
        }),
      );
      return {
        branches: entries.every(([, exists]) => exists !== UNREADABLE)
          ? Object.fromEntries(entries as Array<readonly [string, boolean]>)
          : UNREADABLE,
      };
    },
  },

  plan({ declared, observed, target }) {
    const existing = observed.branches;
    const changes: Array<ChangeProposal<Payload>> = [];
    /**
     * The source is the default branch as it will be once this run finishes, not
     * as it is now. A rename is ordered before these, so branching from the
     * observed name would ask GitHub for a ref the rename has already taken
     * away — a failure with nothing in the plan to explain it.
     */
    const source = declared.renamedTo ?? target.default_branch;
    const needsRename =
      declared.renamedTo !== undefined &&
      declared.renamedTo !== target.default_branch &&
      existing !== UNREADABLE &&
      !existing[declared.renamedTo];

    for (const branch of declared.branches) {
      const key = `ensure_branches.${branch}`;
      if (existing === UNREADABLE) {
        changes.push({
          key,
          from: UNREADABLE,
          to: 'exists',
          ...blockedBy('read.incomplete', 'could not read the repository branches'),
        });
        continue;
      }
      const broughtByRename = branch === declared.renamedTo && target.default_branch !== branch;
      if (existing[branch] || broughtByRename) continue;
      changes.push({
        key,
        from: null,
        to: `branch from ${source || 'the default branch'}`,
        payload: { branch, from: source },
        ...(needsRename ? { guardedBy: ['default_branch.name'] } : {}),
      });
    }

    return changes;
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const payload = change.payload;
          if (!payload?.from) throw new Error('no source branch to create from');
          const { data } = await octokit.request('GET /repos/{owner}/{repo}/git/ref/{ref}', {
            owner,
            repo,
            ref: `heads/${payload.from}`,
          });
          await octokit.request('POST /repos/{owner}/{repo}/git/refs', {
            owner,
            repo,
            ref: `refs/heads/${payload.branch}`,
            sha: (data as { object: { sha: string } }).object.sha,
          });
        }),
      );
    }
    return outcomes;
  },
};
