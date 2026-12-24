/** Configuration variables, which a repository and each of its environments hold. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { sameName } from '../core/names.js';
import { paginateAll } from '../transports/rest.js';
import { blockedBy } from './diagnostics.js';
import type { Draft } from './drafts.js';
import type {
  Change,
  ExistingVariable,
  Managed,
  OnReadError,
  VariableDeclaration,
  VariableSetting,
} from '../types/index.js';

/**
 * Every variable of one collection, or `UNREADABLE`.
 *
 * @param route - The route of the collection.
 * @param params - What the route is filled in with.
 */
export async function readVariables(
  octokit: Octokit,
  route: string,
  params: Record<string, string>,
  onError?: OnReadError,
): Promise<ExistingVariable[] | typeof UNREADABLE> {
  try {
    const listed = (await paginateAll(octokit, `GET ${route}`, {
      ...params,
      per_page: 30,
    })) as Array<ExistingVariable & { visibility?: string }>;
    return listed.map(({ name, value, visibility }) => ({
      name,
      value,
      ...(visibility === undefined ? {} : { visibility }),
    }));
  } catch (error) {
    onError?.(error);
    return UNREADABLE;
  }
}

/**
 * Variables are matched by name without case. One the policy does not name is
 * left alone, and removing one has to be spelled `absent`.
 *
 * @param declared - The variables by name.
 * @param observed - The stored variables, or `UNREADABLE`.
 * @param prefix - The plan key a variable's name follows.
 * @param payload - What a change of the named variable carries.
 */
export function planVariables<Payload>(
  declared: Readonly<Record<string, Managed<VariableDeclaration>>> | undefined,
  observed: unknown,
  prefix: string,
  payload: (variable: string) => Payload,
  draft: Draft,
): void {
  for (const [name, declaration] of Object.entries(declared ?? {})) {
    if (declaration === null || declaration === undefined) continue;
    const wanted: VariableSetting =
      typeof declaration === 'string' ? { value: declaration } : declaration;
    const key = `${prefix}${name}`;
    const removal = wanted.mode === 'absent';
    const to = removal ? null : wanted.value;

    if (observed === undefined || observed === UNREADABLE) {
      draft(key, UNREADABLE, to, {
        ...blockedBy('read.incomplete', 'could not read the existing variables'),
        operation: 'update',
      });
      continue;
    }
    const current = (observed as ExistingVariable[]).find((held) => sameName(held.name, name));
    if (removal) {
      if (!current) continue;
      draft(key, current.value, null, {
        operation: 'delete',
        risk: 'destructive',
        payload: payload(current.name),
      });
      continue;
    }
    if (current?.value === to) continue;
    draft(key, current?.value ?? null, to, {
      operation: current ? 'update' : 'create',
      payload: payload(current?.name ?? name),
    });
  }
}

/**
 * Create, update or delete one variable, as the change says.
 *
 * @param route - The route of the collection.
 * @param params - What the route is filled in with.
 */
export async function sendVariable(
  octokit: Octokit,
  route: string,
  params: Record<string, string>,
  change: Pick<Change, 'operation' | 'to'>,
  name: string,
): Promise<void> {
  if (change.operation === 'delete') {
    const remove: string = `DELETE ${route}/{name}`;
    await octokit.request(remove, { ...params, name });
    return;
  }
  const write: string = change.operation === 'create' ? `POST ${route}` : `PATCH ${route}/{name}`;
  await octokit.request(write, { ...params, name, value: change.to });
}
