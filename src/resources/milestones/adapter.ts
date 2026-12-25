/** The milestones of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { matchByName } from '../../core/collections.js';
import { omitting, stated } from '../adoption.js';
import { attempt } from '../outcomes.js';
import {
  describeMilestone,
  milestoneBody,
  readMilestone,
  sameMilestone,
  writableDue,
} from './model.js';
import { blockedBy, warnedBy } from '../diagnostics.js';
import type { Octokit } from '@octokit/rest';
import type {
  ChangeProposal,
  ExistingMilestone,
  MilestonePolicy,
  Omission,
  OnReadError,
  ResourceAdapter,
} from '../../types/index.js';

interface Observed {
  milestones: Record<string, ExistingMilestone>;
}

interface Payload {
  milestone: MilestonePolicy;
  /** The number of the existing milestone, absent when it has to be created. */
  number?: number;
}

async function readMilestones(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError: OnReadError,
): Promise<Record<string, ExistingMilestone> | typeof UNREADABLE> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/milestones', {
      owner,
      repo,
      state: 'all',
      per_page: 100,
    });
    const found: Record<string, ExistingMilestone> = {};
    for (const entry of pages as Array<Parameters<typeof readMilestone>[0]>) {
      const read = readMilestone(entry);
      if (read) found[read.title] = read;
    }
    return found;
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/**
 * Milestones the policy names, matched by title.
 *
 * GitHub addresses a milestone by number and enforces nothing about titles, so
 * two with the same title can exist side by side. Reading the closed ones as
 * well as the open ones is what keeps this from producing them: the listing
 * endpoint returns only open milestones unless told otherwise, and a retired
 * milestone read as missing would be created again on every run.
 */
export const milestones: ResourceAdapter<'repository', MilestonePolicy[], Observed, Payload> = {
  id: 'milestones',
  async adopt({ octokit, owner, repo, include }) {
    if (!include.has('milestones')) return {};
    const omitted: Omission[] = [];
    const held = await readMilestones(octokit, owner, repo.name, omitting(omitted, 'milestones'));
    if (held === UNREADABLE) return { omitted };
    const found = Object.values(held)
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(({ title, state, due, description }) => ({
        title,
        ...stated({ state, due, description }),
      }));
    return {
      ...(found.length > 0 ? { policy: { milestones: found as MilestonePolicy[] } } : {}),
      omitted,
    };
  },
  scope: 'repository',
  keys: ['milestones.'],
  after: [],
  requires: [],

  declared: (policy) => (policy.milestones?.length ? policy.milestones : undefined),

  observe: {
    parts: ['milestones'],
    async read({ octokit, owner, repo, failed }) {
      const found = await readMilestones(octokit, owner, repo.name, (error) =>
        failed?.('milestones.', error),
      );
      return { milestones: found };
    },
  },

  plan({ declared, observed }) {
    const changes: Array<ChangeProposal<Payload>> = [];
    const existing = observed.milestones;

    for (const wanted of declared) {
      const key = `milestones.${wanted.title}`;

      if (existing === UNREADABLE) {
        changes.push({
          key,
          from: UNREADABLE,
          to: describeMilestone(wanted),
          ...blockedBy('read.incomplete', 'could not read the existing milestones'),
        });
        continue;
      }

      const found = matchByName(
        new Map(Object.entries(existing)),
        wanted.title,
        wanted.rename_from,
      );

      if (wanted.mode === 'absent') {
        if (!found || found.renamedFrom !== undefined) continue;
        changes.push({
          key,
          from: describeMilestone(found.entry),
          to: null,
          payload: { milestone: wanted, number: found.entry.number },
          ...warnedBy(
            'removal.contents',
            'deleting a milestone detaches it from every issue in it; closing it instead retires it and keeps the record',
          ),
          operation: 'delete',
          risk: 'destructive',
        });
        continue;
      }

      const unchanged =
        found !== undefined &&
        found.renamedFrom === undefined &&
        sameMilestone(found.entry, wanted);
      if (unchanged) continue;

      if (typeof wanted.due === 'string' && !writableDue(wanted.due)) {
        changes.push({
          key,
          from: found ? describeMilestone(found.entry) : null,
          to: describeMilestone(wanted),
          ...blockedBy(
            'declaration.invalid',
            '"due" is not a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ',
          ),
        });
        continue;
      }

      if (!found) {
        changes.push({
          key,
          from: null,
          to: describeMilestone(wanted),
          payload: { milestone: wanted },
        });
        continue;
      }

      changes.push({
        key,
        from: describeMilestone(found.entry),
        to: describeMilestone(wanted),
        payload: { milestone: wanted, number: found.entry.number },
      });
    }

    return changes;
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          if (!change.payload) throw new Error('no milestone to change');
          const { milestone, number } = change.payload;

          if (milestone.mode === 'absent') {
            await octokit.request('DELETE /repos/{owner}/{repo}/milestones/{milestone_number}', {
              owner,
              repo,
              milestone_number: number ?? 0,
            });
            return;
          }

          const body = milestoneBody(milestone);

          if (number === undefined) {
            const create: string = 'POST /repos/{owner}/{repo}/milestones';
            await octokit.request(create, { owner, repo, ...body });
            return;
          }
          await octokit.request('PATCH /repos/{owner}/{repo}/milestones/{milestone_number}', {
            owner,
            repo,
            milestone_number: number,
            ...body,
          });
        }),
      );
    }
    return outcomes;
  },
};
