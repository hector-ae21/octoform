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
 * A client answering listings from a table. A listing the table does not hold
 * is refused, and so is every write when `failing` is set.
 */
export function stubClient(listings: Record<string, unknown[]> = {}, failing = false): StubClient {
  const calls: StubClient['calls'] = [];
  const answer = <T>(route: string, params: Record<string, unknown>, data: T | undefined): T => {
    calls.push({ route, params });
    if (data === undefined) throw Object.assign(new Error('refused'), { status: 403 });
    return data;
  };
  const octokit = {
    paginate: async (route: string, params: Record<string, unknown>) =>
      answer(route, params, listings[route]),
    request: async (route: string, params: Record<string, unknown>) =>
      answer(route, params, failing ? undefined : { data: {} }),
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
