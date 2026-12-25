/**
 * Entries GitHub can list, create and delete but not update, so that a change
 * removes the entry and creates it again.
 */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { errorStatus } from '../transports/errors.js';
import { paginateAll } from '../transports/rest.js';
import { blockedBy, warnedIf } from './diagnostics.js';
import { drafted } from './drafts.js';
import { describeError } from './outcomes.js';
import { deployKeysDisabled, unmadeInRepository } from './refusals.js';
import type {
  ChangeOutcome,
  OnReadError,
  PlannedChange,
  ReplaceableFamily,
  ReplaceableWanted,
  ReplacementPayload,
  ResourceScopes,
  StoredEntry,
} from '../types/index.js';

/** Every stored entry, or `UNREADABLE`. */
export async function readReplaceable<Body, Raw extends { id: number }>(
  octokit: Octokit,
  path: string,
  params: Record<string, string>,
  body: (listed: Raw) => Body,
  onError: OnReadError,
): Promise<Array<StoredEntry<Body>> | typeof UNREADABLE> {
  try {
    const listed = (await paginateAll(octokit, `GET ${path}`, params)) as Raw[];
    return listed.map((entry) => ({ id: entry.id, body: body(entry) }));
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/**
 * One change for each declared entry that differs from what is stored. An entry
 * the policy does not name is left alone.
 *
 * @param observed - The stored entries, or `UNREADABLE`.
 */
export function planReplaceable<Body>(
  family: ReplaceableFamily<Body>,
  wanted: ReadonlyArray<ReplaceableWanted<Body>>,
  observed: unknown,
): ReturnType<typeof drafted<ReplacementPayload<Body>>> {
  return drafted<ReplacementPayload<Body>>((draft) => {
    for (const { key, identity, absent, body } of wanted) {
      if (observed === undefined || observed === UNREADABLE) {
        draft(key, UNREADABLE, absent ? null : family.describe(body()), {
          ...blockedBy('read.incomplete', `could not read the existing ${family.named}`),
          operation: 'update',
          risk: absent ? 'destructive' : family.risk,
        });
        continue;
      }
      const stored = (observed as Array<StoredEntry<Body>>).find(
        (entry) => family.identity(entry.body) === identity,
      );
      if (absent) {
        if (!stored) continue;
        draft<ReplacementPayload<Body>>(key, family.describe(stored.body), null, {
          operation: 'delete',
          risk: 'destructive',
          payload: { op: 'remove', id: stored.id },
        });
        continue;
      }
      const next = body(stored?.body);
      if (stored && family.same(next, stored.body)) continue;
      draft<ReplacementPayload<Body>>(
        key,
        stored ? family.describe(stored.body) : null,
        family.describe(next),
        {
          operation: stored ? 'update' : 'create',
          risk: family.risk,
          ...warnedIf(family.warning?.(next, stored?.body)),
          payload: stored
            ? { op: 'replace', id: stored.id, previous: stored.body, next }
            : { op: 'create', next },
        },
      );
    }
  });
}

/** Removals go first and creations last, so that a name is free when it is taken. */
function turn({ operation }: PlannedChange<unknown>): number {
  return ['delete', 'update', 'create'].indexOf(operation);
}

/** A request that may have been executed although nothing says so. */
function unanswered(error: unknown): boolean {
  const status = errorStatus(error);
  return status === undefined || status === 408 || status >= 500;
}

interface Target<Body> {
  family: ReplaceableFamily<Body>;
  octokit: Octokit;
  params: Record<string, string>;
}

/** Send the changes of one family, one request at a time. */
export async function applyReplaceable<Body>(
  family: ReplaceableFamily<Body>,
  { octokit, owner, repo }: ResourceScopes['repository']['write'],
  changes: ReadonlyArray<PlannedChange<ReplacementPayload<Body>>>,
): Promise<ChangeOutcome[]> {
  const target = { family, octokit, params: { owner, repo } };
  const outcomes: ChangeOutcome[] = [];
  for (const change of [...changes].sort((first, second) => turn(first) - turn(second))) {
    const { id, payload } = change;
    try {
      if (!payload) throw new Error(`no entry of the ${family.named} to change`);
      if (payload.op === 'create') await create(target, payload.next);
      else if (payload.op === 'remove') await remove(target, payload.id);
      else {
        outcomes.push({
          id,
          ...(await replace(target, payload.id, payload.next, payload.previous)),
        });
        continue;
      }
      outcomes.push({ id, outcome: 'applied' });
    } catch (error) {
      outcomes.push({ id, ...unmadeInRepository(error) });
    }
  }
  return outcomes;
}

/** An entry that is not there counts as removed. */
async function remove<Body>({ family, octokit, params }: Target<Body>, id: number): Promise<void> {
  /** The routes are held in variables so their typing does not fix the parameters here. */
  const route: string = `DELETE ${family.path}/{${family.idName}}`;
  try {
    await octokit.request(route, { ...params, [family.idName]: id });
  } catch (error) {
    if (errorStatus(error) !== 404) throw error;
  }
}

/** The body goes as `data`, so that none of its names is taken for a request option. */
async function create<Body>({ family, octokit, params }: Target<Body>, body: Body): Promise<void> {
  const route: string = `POST ${family.path}`;
  await octokit.request(route, { ...params, data: body });
}

/** Whether an entry is stored as `body` says, or nothing when the list cannot be read. */
async function stored<Body>(
  { family, octokit, params }: Target<Body>,
  body: Body,
): Promise<boolean | undefined> {
  const listed = await readReplaceable(
    octokit,
    family.path,
    params,
    family.listed,
    () => undefined,
  );
  if (listed === UNREADABLE) return undefined;
  return listed.some(
    (entry) =>
      family.identity(entry.body) === family.identity(body) && family.same(body, entry.body),
  );
}

/**
 * Remove and create again, putting the previous entry back when the new one is
 * refused, unless the previous one would be refused for the same reason.
 */
async function replace<Body>(
  target: Target<Body>,
  id: number,
  next: Body,
  previous: Body,
): Promise<ReturnType<typeof unmadeInRepository> | { outcome: 'applied' }> {
  await remove(target, id);
  try {
    await create(target, next);
    return { outcome: 'applied' };
  } catch (error) {
    const found = unanswered(error) ? await stored(target, next) : false;
    if (found) return { outcome: 'applied' };
    if (deployKeysDisabled(error)) {
      const refused = unmadeInRepository(error);
      return {
        ...refused,
        error: `${refused.error ?? ''}. The previous key was removed and cannot be put back`,
      };
    }
    const unknown =
      found === undefined ? '. The list could not be read, so the new one may be there' : '';
    try {
      await create(target, previous);
    } catch (again) {
      return {
        outcome: 'failed',
        error:
          `The previous one was removed and could not be put back. ` +
          `New one: ${describeError(error)}. Previous one: ${describeError(again)}${unknown}`,
      };
    }
    return { outcome: 'failed', error: `${describeError(error)}. The previous one is back` };
  }
}
