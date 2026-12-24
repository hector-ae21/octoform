/** The default branch of a repository. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { attempt } from '../outcomes.js';
import { workflowsNaming } from '../workflows.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import type { ChangeProposal, PolicySet, RepoDetail, ResourceAdapter } from '../../types/index.js';

type Declared = NonNullable<PolicySet['default_branch']> & { name: string };

interface Observed {
  workflowsNamingDefaultBranch?: string[];
}

interface Payload {
  from: string;
  to: string;
}

function planDefaultBranch(
  repo: RepoDetail,
  wanted: string,
  renameFrom: Declared['rename_from'],
  affected: string[] | undefined,
): Array<ChangeProposal<Payload>> {
  const changes: Array<ChangeProposal<Payload>> = [];
  const current = repo.default_branch;
  if (!current) {
    changes.push({
      key: 'default_branch.name',
      from: null,
      to: wanted,
      ...blockedBy(
        'conflict.state',
        'the repository has no default branch to rename, probably because it is empty',
      ),
    });
    return changes;
  }
  if (current === wanted) return changes;

  if (isManaged(renameFrom) && !renameFrom.includes(current)) {
    changes.push({
      key: 'default_branch.name',
      from: current,
      to: wanted,
      ...blockedBy(
        'conflict.current-name',
        `current default branch "${current}" is not in rename_from (${renameFrom.join(', ')})`,
      ),
    });
    return changes;
  }

  const warning =
    affected === undefined
      ? warnedBy(
          'read.incomplete',
          'workflow files could not be read, so any that name the old branch are unknown',
        )
      : affected.length > 0
        ? warnedBy(
            'workflow.affected',
            `${affected.join(', ')} name "${current}" and will stop triggering until updated`,
          )
        : undefined;

  changes.push({
    key: 'default_branch.name',
    from: current,
    to: wanted,
    ...warnedIf(warning),
    payload: { from: current, to: wanted },
  });
  return changes;
}

/**
 * Renaming the default branch is the one change here that reaches outside the
 * repository's settings: GitHub retargets open pull requests and redirects the
 * old name, but it does not rewrite a workflow that names the branch, nor
 * anyone's clone. So `rename_from` exists to keep the rename deliberate — it
 * only fires for a branch whose current name was actually anticipated — and
 * any workflow naming the old branch is attached to the change as a warning,
 * because after the rename those workflows quietly stop triggering.
 */
export const defaultBranch: ResourceAdapter<'repository', Declared, Observed, Payload> = {
  id: 'default_branch',
  scope: 'repository',
  keys: ['default_branch.'],
  after: [],
  requires: [],

  declared: (policy) =>
    isManaged(policy.default_branch?.name) ? (policy.default_branch as Declared) : undefined,

  observe: {
    parts: ['workflowsNamingDefaultBranch'],
    async read({ octokit, owner, repo, failed }, declared) {
      if (!declared.name || !repo.default_branch || declared.name === repo.default_branch) {
        return undefined;
      }
      const naming = await workflowsNaming(
        octokit,
        owner,
        repo.name,
        repo.default_branch,
        (error) => failed?.('default_branch.name', error),
      );
      return { workflowsNamingDefaultBranch: naming ?? UNREADABLE };
    },
  },

  plan({ declared, observed, target }) {
    const affected = observed.workflowsNamingDefaultBranch;
    return planDefaultBranch(
      target,
      declared.name,
      declared.rename_from,
      affected === UNREADABLE ? undefined : affected,
    ).map((change) => ({ ...change, risk: 'sensitive' as const }));
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          if (!change.payload) throw new Error('no branch to rename from');
          await octokit.request('POST /repos/{owner}/{repo}/branches/{branch}/rename', {
            owner,
            repo,
            branch: change.payload.from,
            new_name: change.payload.to,
          });
        }),
      );
    }
    return outcomes;
  },
};
