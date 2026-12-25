/** An in-memory client and the small values the resource tests are built from. */

import type { Octokit } from '@octokit/rest';
import type { PlanOptions, RepoDetail } from '../../src/types/index.js';
import { capability } from '../../src/github/capabilities.js';

export interface StubClient {
  octokit: Octokit;
  /** Every route asked for, listings and writes alike. */
  calls: Array<{ route: string; params: Record<string, unknown> }>;
}

/**
 * A client answering reads from a table. A listing or `GET` the table does not
 * hold is refused, one it holds as `null` is not found, one it holds as an
 * error is answered with that error, and every write is refused when `failing` is set.
 */
export function stubClient(listings: Record<string, unknown> = {}, failing = false): StubClient {
  const calls: StubClient['calls'] = [];
  const answer = <T>(route: string, params: Record<string, unknown>, data: T | undefined): T => {
    calls.push({ route, params });
    if (data === undefined) throw Object.assign(new Error('refused'), { status: 403 });
    if (data instanceof Error) throw data;
    if (data === null) throw Object.assign(new Error('Not Found'), { status: 404 });
    return data;
  };
  const octokit = {
    paginate: async (route: string, params: Record<string, unknown>) =>
      answer(route, params, listings[route]),
    request: async (route: string, params: Record<string, unknown>) => {
      if (!route.startsWith('GET ')) {
        return answer(route, params, failing ? undefined : { data: {} });
      }
      const held = failing ? undefined : listings[route];
      return answer(
        route,
        params,
        held === undefined || held === null || held instanceof Error ? held : { data: held },
      );
    },
  } as unknown as Octokit;
  return { octokit, calls };
}

export const REPOSITORY: RepoDetail = {
  name: 'thing',
  visibility: 'public',
  archived: false,
  default_branch: 'main',
  description: null,
  homepage: null,
  topics: [],
  settings: {},
};

export const OPTIONS: PlanOptions = {
  rulesetCapability: capability('supported', 'assumed by these tests', 'permission'),
  ownerKind: 'org',
};

/** Freeze a value and everything it holds, so that changing any of it throws. */
export function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const held of Object.values(value)) frozen(held);
    Object.freeze(value);
  }
  return value;
}
