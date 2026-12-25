/** Complete lists of selected repositories, as organization settings hold them. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { includesName, movedTo, nameKey, sameName } from '../core/names.js';
import { external } from '../report/format.js';
import { errorStatus } from '../transports/errors.js';
import { paginateAll } from '../transports/rest.js';
import { allOf, blockedBy, readFailure } from './diagnostics.js';
import type { Draft } from './drafts.js';
import type { Blocked, ExistingRepositoryRef, NameLookup, OnReadError } from '../types/index.js';

/** The selected repositories a route lists, or `UNREADABLE`. */
export async function readRepositories(
  octokit: Octokit,
  path: string,
  params: Record<string, string | number>,
  onError: OnReadError,
): Promise<ExistingRepositoryRef[] | typeof UNREADABLE> {
  try {
    const list = (await paginateAll(octokit, `GET ${path}`, params)) as ExistingRepositoryRef[];
    return list.map(({ id, name }) => ({ id, name }));
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/**
 * The id of every declared name, or why it has none. A name one of the stored
 * selections already holds is not asked for.
 */
export async function lookUpRepositories(
  octokit: Octokit,
  org: string,
  names: readonly string[],
  stored: readonly ExistingRepositoryRef[],
): Promise<Record<string, NameLookup> | undefined> {
  const found: Record<string, NameLookup> = {};
  const unknown: string[] = [];
  for (const name of names) {
    const held = stored.find((repository) => sameName(repository.name, name));
    if (held) found[nameKey(name)] = { id: held.id };
    else if (!includesName(unknown, name)) unknown.push(name);
  }
  await Promise.all(
    unknown.map(async (name) => {
      try {
        const { data } = await octokit.request('GET /repos/{owner}/{repo}', {
          owner: org,
          repo: name,
        });
        const now = movedTo(data, org, name);
        if (now !== undefined) {
          found[nameKey(name)] = {
            problem: `"${external(name)}" is now "${external(now)}"`,
            code: 'reference.not-found',
          };
          return;
        }
        const { id, visibility } = data as { id: number; visibility?: string };
        found[nameKey(name)] = { id, ...(visibility === 'public' ? { public: true } : {}) };
      } catch (error) {
        if (errorStatus(error) === 404) {
          found[nameKey(name)] = {
            problem: `there is no repository "${external(name)}" in ${external(org)}`,
            code: 'reference.not-found',
          };
          return;
        }
        const { code, reason } = readFailure(error);
        found[nameKey(name)] = {
          problem: `could not read repository "${external(name)}": ${reason}`,
          code,
        };
      }
    }),
  );
  return Object.keys(found).length > 0 ? found : undefined;
}

/** The ids of the declared repositories, or why they cannot be told. */
export function resolvedRepositories(
  names: readonly string[],
  lookups: Readonly<Record<string, NameLookup>> | undefined,
): { ids: number[] } | { refused: Blocked } {
  const ids: number[] = [];
  const problems: Blocked[] = [];
  for (const name of names) {
    const found = lookups?.[nameKey(name)];
    if (!found) {
      problems.push(blockedBy('read.incomplete', `could not read repository "${external(name)}"`));
    } else if ('problem' in found) {
      problems.push(blockedBy(found.code ?? 'reference.not-found', found.problem));
    } else ids.push(found.id);
  }
  const refused = allOf(problems);
  return refused ? { refused } : { ids };
}

/** The names of stored repositories. */
export const namesOf = (repositories: readonly ExistingRepositoryRef[]): string[] =>
  repositories.map((repository) => repository.name);

/**
 * One change for a complete list of repositories.
 *
 * @param stored - What is selected, `UNREADABLE`, or `null` when GitHub holds no
 *   selection to read yet.
 * @param lookups - What the declared names resolved to.
 */
export function planRepositories<Payload>(
  key: string,
  names: readonly string[],
  stored: readonly ExistingRepositoryRef[] | null | typeof UNREADABLE,
  lookups: Readonly<Record<string, NameLookup>> | undefined,
  payload: (ids: number[]) => Payload,
  draft: Draft,
  extra: { refused?: Blocked; waitsFor?: string[] } = {},
): void {
  const risk = 'sensitive' as const;
  const shown = [...names];
  if (extra.refused !== undefined || stored === UNREADABLE) {
    draft(key, UNREADABLE, shown, {
      risk,
      operation: 'update',
      ...(extra.refused ??
        blockedBy('read.incomplete', 'could not read the selected repositories')),
    });
    return;
  }
  const found = resolvedRepositories(names, lookups);
  if ('refused' in found) {
    draft(key, stored ? namesOf(stored) : null, shown, {
      risk,
      operation: 'update',
      ...found.refused,
    });
    return;
  }
  if (
    stored &&
    sameIds(
      stored.map(({ id }) => id),
      found.ids,
    )
  )
    return;
  draft<Payload>(key, stored ? namesOf(stored) : null, shown, {
    risk,
    operation: 'update',
    payload: payload(found.ids),
    ...(extra.waitsFor ? { waitsFor: extra.waitsFor } : {}),
  });
}

function sameIds(first: readonly number[], second: readonly number[]): boolean {
  const form = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join();
  return form(first) === form(second);
}
