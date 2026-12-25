/**
 * Opening one repository the configuration lets be touched, shared by the
 * operations and the commands, which do not import each other.
 */

import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType, resolvePolicy } from '../config/resolve.js';
import { movedTo, sameName } from '../core/names.js';
import { detectOwnerKind, readPropertyValues } from '../github/client.js';
import { EXIT_BLOCKED } from '../cli-exit-codes.js';
import { printable } from '../report/format.js';
import { complain } from '../report/io.js';
import { errorStatus } from '../transports/errors.js';
import type {
  ErrorCode,
  OperationRepository,
  OwnerScope,
  RepoState,
  StoppedOperation,
} from '../types/index.js';

/**
 * Say why nothing is sent.
 *
 * @param message - Built with `quote` around every value that came from outside.
 */
export function stopped(
  outcome: 'refused' | 'failed',
  code: ErrorCode,
  message: (quote: (value: string) => string) => string,
): StoppedOperation {
  complain(message(printable));
  return { status: EXIT_BLOCKED, outcome, error: { code, message: message(String) } };
}

/**
 * What a read of the target answers, or `undefined` when there is none. Any
 * other failure is thrown.
 */
export async function readTarget<Target>(
  read: () => Promise<{ data: unknown }>,
): Promise<Target | undefined> {
  try {
    return (await read()).data as Target;
  } catch (error) {
    if (errorStatus(error) !== 404) throw error;
    return undefined;
  }
}

const excluded = (where: (quote: (value: string) => string) => string): StoppedOperation =>
  stopped(
    'refused',
    'run.repository-excluded',
    (quote) => `${where(quote)} is excluded by the configuration.`,
  );

const unmanaged = (where: (quote: (value: string) => string) => string): StoppedOperation =>
  stopped(
    'refused',
    'run.repository-excluded',
    (quote) => `${where(quote)} has manage: false in the configuration.`,
  );

/**
 * Read a repository, refusing one the configuration excludes or declares with
 * `manage: false`, under the name asked for or the one GitHub answers with, and
 * one that moved. The recorded type is read only when a type could say so.
 *
 * @param options - `allowUnmanaged` accepts a repository with `manage: false`,
 *   for a command that changes that very setting.
 */
export async function openRepository(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: { readonly allowUnmanaged?: boolean } = {},
): Promise<OperationRepository | StoppedOperation> {
  const { owner } = scope;
  const found = await readTarget<RepoState & { id: number; owner: { login: string } }>(() =>
    octokit.request('GET /repos/{owner}/{repo}', { owner, repo: requested }),
  );
  const absent = (): StoppedOperation =>
    stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `${quote(owner)} has no repository "${quote(requested)}", or the token cannot see it.`,
    );
  if (!found) return absent();

  const asked = (quote: (value: string) => string): string =>
    `"${quote(requested)}" of ${quote(owner)}`;
  if (isExcluded(scope, requested)) return excluded(asked);
  const now = movedTo(found, owner, requested);
  if (now !== undefined) {
    if (
      !options.allowUnmanaged &&
      resolvePolicy(scope, { ...found, name: requested }).manage === false
    ) {
      return unmanaged(asked);
    }
    return stopped(
      'refused',
      'run.state-conflict',
      (quote) => `${asked(quote)} is now "${quote(now)}", so name it that way.`,
    );
  }
  if (!sameName(found.owner.login, owner)) return absent();

  const where = (quote: (value: string) => string): string =>
    `"${quote(found.name)}" of ${quote(owner)}`;
  if (isExcluded(scope, found.name)) return excluded(where);

  let type: string | undefined;
  const property = scope.classify?.property;
  if (
    !options.allowUnmanaged &&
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
  if (!options.allowUnmanaged && resolvePolicy(scope, { ...found, type }).manage === false) {
    return unmanaged(where);
  }

  const { id, name, default_branch: defaultBranch, visibility, archived } = found;
  return {
    id,
    name,
    defaultBranch,
    archived: archived === true,
    ...(visibility === undefined ? {} : { visibility }),
  };
}
