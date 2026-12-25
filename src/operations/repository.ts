/** What an operation acts on, and whether the configuration lets it be touched. */

import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType, resolvePolicy } from '../config/resolve.js';
import { sameName } from '../core/names.js';
import { detectOwnerKind, readPropertyValues } from '../github/client.js';
import { EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { readTarget, stopped } from './operation.js';
import type {
  OperationCollection,
  OperationRepository,
  OwnerScope,
  RepoState,
  StoppedOperation,
} from '../types/index.js';

/**
 * Read a repository, refusing one the configuration excludes or declares with
 * `manage: false`. The recorded type is read only when a type could say so.
 */
export async function openRepository(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
): Promise<OperationRepository | StoppedOperation> {
  const { owner } = scope;
  const found = await readTarget<RepoState & { owner: { login: string } }>(() =>
    octokit.request('GET /repos/{owner}/{repo}', { owner, repo: requested }),
  );
  if (!found || !sameName(found.owner.login, owner)) {
    return stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `${quote(owner)} has no repository "${quote(requested)}", or the token cannot see it.`,
    );
  }

  const where = (quote: (value: string) => string): string =>
    `"${quote(found.name)}" of ${quote(owner)}`;
  if (isExcluded(scope, found.name)) {
    return stopped(
      'refused',
      'run.repository-excluded',
      (quote) => `${where(quote)} is excluded by the configuration.`,
    );
  }

  let type: string | undefined;
  const property = scope.classify?.property;
  if (
    property &&
    repoType(scope, found) === undefined &&
    Object.values(scope.types ?? {}).some((policy) => policy?.manage === false) &&
    (await detectOwnerKind(octokit, owner)) === 'org'
  ) {
    const values = await readPropertyValues(octokit, owner, property);
    if (!values) {
      return stopped(
        'refused',
        'github.error',
        (quote) =>
          `The custom property values of ${quote(owner)} cannot be read, so whether ${where(quote)} is managed is unknown.`,
      );
    }
    type = values.get(found.name);
  }
  if (resolvePolicy(scope, { ...found, type }).manage === false) {
    return stopped(
      'refused',
      'run.repository-excluded',
      (quote) => `${where(quote)} has manage: false in the configuration.`,
    );
  }

  const { name, default_branch: defaultBranch, visibility } = found;
  return { name, defaultBranch, ...(visibility === undefined ? {} : { visibility }) };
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
    const { name, visibility } = repository;
    return {
      repository: name,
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
