/** What an operation acts on, and whether the configuration lets it be touched. */

import type { Octokit } from '@octokit/rest';
import { detectOwnerKind } from '../github/client.js';
import { EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { openRepository, readTarget, stopped } from '../shared/target.js';
import type { OperationCollection, OwnerScope, StoppedOperation } from '../types/index.js';

export { openRepository };

/** Refuse to write when the name no longer leads to the repository that was shown. */
export async function replacedRepository(
  octokit: Octokit,
  { id, params, place }: OperationCollection,
): Promise<StoppedOperation | undefined> {
  if (id === undefined) return undefined;
  const found = await readTarget<{ id: number }>(() =>
    octokit.request('GET /repos/{owner}/{repo}', params as { owner: string; repo: string }),
  );
  if (found?.id === id) return undefined;
  return stopped(
    'refused',
    'run.state-conflict',
    (quote) => `${quote(place)} is no longer the repository shown above, so nothing was sent.`,
  );
}

/**
 * The collection of one repository, opened as {@link openRepository} does, or
 * of the organization when none is named. A personal account has none of its own.
 */
export async function openCollection(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string | undefined,
): Promise<OperationCollection | StoppedOperation> {
  const { owner } = scope;
  if (repo !== undefined) {
    const repository = await openRepository(octokit, scope, repo);
    if ('error' in repository) return repository;
    const { id, name, visibility, archived } = repository;
    return {
      repository: name,
      id,
      archived,
      ...(visibility === undefined ? {} : { visibility }),
      path: '/repos/{owner}/{repo}',
      params: { owner, repo: name },
      place: `${owner}/${name}`,
    };
  }
  if ((await detectOwnerKind(octokit, owner)) !== 'org') {
    const refused = stopped(
      'refused',
      'config.not-applicable',
      (quote) =>
        `"${quote(owner)}" is a personal account, so name one of its repositories with --repo.`,
    );
    return { ...refused, status: EXIT_USAGE_ERROR };
  }
  return { path: '/orgs/{org}', params: { org: owner }, place: owner };
}
