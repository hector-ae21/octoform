/** The labels of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { matchByName } from '../../core/collections.js';
import { nameKey } from '../../core/names.js';
import { omitting, stated } from '../adoption.js';
import { attempt } from '../outcomes.js';
import { describeLabel, labelBody, readLabel, sameLabel } from './model.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import type { Octokit } from '@octokit/rest';
import type {
  ChangeProposal,
  ExistingLabel,
  LabelPolicy,
  Omission,
  OnReadError,
  ResourceAdapter,
} from '../../types/index.js';

interface Observed {
  labels: Record<string, ExistingLabel>;
}

interface Payload {
  label: LabelPolicy;
  /** The name the label has now, absent when it has to be created. */
  name?: string;
}

async function readLabels(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError: OnReadError,
): Promise<Record<string, ExistingLabel> | typeof UNREADABLE> {
  try {
    const pages = await octokit.paginate('GET /repos/{owner}/{repo}/labels', {
      owner,
      repo,
      per_page: 100,
    });
    const found: Record<string, ExistingLabel> = {};
    for (const entry of pages as Array<Parameters<typeof readLabel>[0]>) {
      const read = readLabel(entry);
      if (read) found[read.name] = read;
    }
    return found;
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/**
 * Labels the policy names, and only those.
 *
 * Deleting a label takes it off every issue and pull request it was on, and
 * nothing gives it back, so it happens only where the file says `absent`. That
 * is also why a declared label with no match is checked against `rename_from`
 * first: creating a new one and leaving the old is untidy, but recreating a
 * renamed label under its new name would silently lose every issue it marked.
 */
export const labels: ResourceAdapter<'repository', LabelPolicy[], Observed, Payload> = {
  id: 'labels',
  async adopt({ octokit, owner, repo, include }) {
    if (!include.has('labels')) return {};
    const omitted: Omission[] = [];
    const held = await readLabels(octokit, owner, repo.name, omitting(omitted, 'labels'));
    if (held === UNREADABLE) return { omitted };
    const found = Object.values(held)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ name, color, description }) => ({ name, ...stated({ color, description }) }));
    return { ...(found.length > 0 ? { policy: { labels: found as LabelPolicy[] } } : {}), omitted };
  },
  scope: 'repository',
  keys: ['labels.'],
  after: [],
  requires: [],

  declared: (policy) => (policy.labels?.length ? policy.labels : undefined),

  observe: {
    parts: ['labels'],
    async read({ octokit, owner, repo, failed }) {
      const found = await readLabels(octokit, owner, repo.name, (error) =>
        failed?.('labels.', error),
      );
      return { labels: found };
    },
  },

  plan({ declared, observed }) {
    const changes: Array<ChangeProposal<Payload>> = [];
    const existing = observed.labels;

    for (const wanted of declared) {
      const key = `labels.${wanted.name}`;

      if (existing === UNREADABLE) {
        changes.push({
          key,
          from: UNREADABLE,
          to: describeLabel(wanted),
          ...blockedBy('read.incomplete', 'could not read the existing labels'),
        });
        continue;
      }

      /** GitHub tells two labels apart without case, so a difference in case is an update. */
      const found = matchByName(
        new Map(Object.values(existing).map((label) => [nameKey(label.name), label])),
        nameKey(wanted.name),
        wanted.rename_from?.map(nameKey),
      );

      if (wanted.mode === 'absent') {
        if (!found || found.renamedFrom !== undefined) continue;
        changes.push({
          key,
          from: describeLabel(found.entry),
          to: null,
          payload: { label: wanted, name: found.entry.name },
          ...warnedBy(
            'removal.contents',
            `deleting a label removes it from every issue and pull request that carries it${found.entry.default ? ', and this is one GitHub creates with a new repository' : ''}`,
          ),
          operation: 'delete',
          risk: 'destructive',
        });
        continue;
      }

      if (!found) {
        changes.push({ key, from: null, to: describeLabel(wanted), payload: { label: wanted } });
        continue;
      }

      if (found.renamedFrom === undefined && sameLabel(found.entry, wanted)) continue;

      const renamed =
        found.renamedFrom === undefined
          ? undefined
          : warnedBy(
              'rename.preserved',
              `renaming "${found.entry.name}" keeps it on every issue it already marks`,
            );
      changes.push({
        key,
        from: describeLabel(found.entry),
        to: describeLabel(wanted),
        payload: { label: wanted, name: found.entry.name },
        ...warnedIf(renamed),
      });
    }

    return changes;
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          if (!change.payload) throw new Error('no label to change');
          const { label, name } = change.payload;

          if (label.mode === 'absent') {
            await octokit.request('DELETE /repos/{owner}/{repo}/labels/{name}', {
              owner,
              repo,
              name: name ?? label.name,
            });
            return;
          }

          if (name === undefined) {
            const create: string = 'POST /repos/{owner}/{repo}/labels';
            await octokit.request(create, { owner, repo, ...labelBody(label) });
            return;
          }

          await octokit.request('PATCH /repos/{owner}/{repo}/labels/{name}', {
            owner,
            repo,
            name,
            ...labelBody(label, name),
          });
        }),
      );
    }
    return outcomes;
  },
};
