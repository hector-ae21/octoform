/** The pull request creation cap of a repository and who bypasses it. */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey } from '../../core/names.js';
import { paginateAll } from '../../transports/rest.js';
import { blockedBy } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { manages } from '../organization-family.js';
import {
  fetchCap,
  notOffered,
  planPullRequestCap,
  pullRequestCapBody,
  readCapResource,
  unmadeCap,
} from '../pull-request-cap.js';
import { unmadeInRepository } from '../refusals.js';
import type { PullRequestCapPayload } from '../pull-request-cap.js';
import type {
  ChangeOutcome,
  InteractionsPolicy,
  Observation,
  PlannedChange,
  RepoStructure,
  ResourceAdapter,
  UnattributedOutcome,
} from '../../types/index.js';

/** The routes are held in variables so their typing does not fix the parameters here. */
const CAP_PATH: string = '/repos/{owner}/{repo}/interaction-limits/pulls/creation-cap';
const BYPASS_PATH: string = '/repos/{owner}/{repo}/interaction-limits/pulls/bypass-list';

const PREFIX = 'interactions.pull_request_cap.';
const BYPASS_KEY = `${PREFIX}bypass`;

/** How many logins the bypass list holds. */
const BYPASS_LIMIT = 100;

type Observed = Required<Pick<RepoStructure, 'pullRequestCap' | 'pullRequestCapBypass'>>;

interface BypassPayload {
  kind: 'bypass';
  add: string[];
  remove: string[];
  /** Whether the list would pass its limit unless logins were removed first. */
  removeFirst: boolean;
}

type Payload = PullRequestCapPayload | BypassPayload;

async function fetchBypass(
  octokit: Octokit,
  parameters: Record<string, string>,
): Promise<string[]> {
  const users = await paginateAll(octokit, `GET ${BYPASS_PATH}`, parameters);
  return users.map((user) => (user as { login: string }).login);
}

const listed = (logins: readonly string[]): string[] =>
  [...logins].sort((a, b) => nameKey(a).localeCompare(nameKey(b)));

const without = (logins: readonly string[], others: readonly string[]): string[] => {
  const held = new Set(others.map(nameKey));
  return logins.filter((login) => !held.has(nameKey(login)));
};

/** Only the keys the policy writes are changed. */
export const interactions: ResourceAdapter<'repository', InteractionsPolicy, Observed, Payload> = {
  id: 'interactions',
  scope: 'repository',
  keys: ['interactions.'],
  after: [],
  requires: [],

  declared: ({ interactions: declared }) => (declared && manages(declared) ? declared : undefined),

  observe: {
    parts: ['pullRequestCap', 'pullRequestCapBypass'],
    async read({ octokit, owner, repo, failed }, { pull_request_cap: cap }) {
      const parameters = { owner, repo: repo.name };
      const { bypass, ...settings } = cap ?? {};
      const state: Partial<Observation<Observed>> = {};
      if (manages(settings)) {
        state.pullRequestCap = await readCapResource(
          () => fetchCap(octokit, `GET ${CAP_PATH}`, parameters),
          (error) => failed?.(PREFIX, error),
        );
      }
      if (isManaged(bypass)) {
        state.pullRequestCapBypass = await readCapResource(
          () => fetchBypass(octokit, parameters),
          (error) => failed?.(BYPASS_KEY, error),
        );
      }
      return state as Observation<Observed>;
    },
  },

  plan: ({ declared, observed }) =>
    drafted<Payload>((draft) => {
      const cap = declared.pull_request_cap ?? {};
      planPullRequestCap(PREFIX, cap, observed.pullRequestCap, draft);

      const wanted = cap.bypass;
      if (!isManaged(wanted)) return;
      const held = observed.pullRequestCapBypass;
      if (held === UNREADABLE || held === false) {
        draft(BYPASS_KEY, held === false ? null : UNREADABLE, listed(wanted), {
          risk: 'sensitive',
          operation: 'update',
          ...(held === false
            ? notOffered('a bypass list of the pull request creation cap')
            : blockedBy('read.incomplete', 'could not read the bypass list of the cap')),
        });
        return;
      }
      const add = without(wanted, held);
      const remove = without(held, wanted);
      if (add.length === 0 && remove.length === 0) return;
      draft<Payload>(BYPASS_KEY, listed(held), listed(wanted), {
        risk: add.length > 0 ? 'sensitive' : 'normal',
        operation: 'update',
        payload: {
          kind: 'bypass',
          add,
          remove,
          removeFirst: held.length + add.length > BYPASS_LIMIT,
        },
      });
    }),

  async apply({ octokit, owner, repo }, changes) {
    const outcomes: ChangeOutcome[] = [];
    const send = async (
      group: ReadonlyArray<PlannedChange<Payload>>,
      request: () => Promise<void>,
    ): Promise<void> => {
      if (group.length === 0) return;
      let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
      try {
        await request();
      } catch (error) {
        result = unmadeCap(error, unmadeInRepository);
      }
      outcomes.push(...group.map(({ id }) => ({ id, ...result })));
    };

    const capped = changes.filter(({ payload }) => payload?.kind === 'cap');
    await send(capped, async () => {
      await octokit.request(`PATCH ${CAP_PATH}`, { owner, repo, ...pullRequestCapBody(capped) });
    });
    for (const change of changes) {
      const { payload } = change;
      if (payload?.kind !== 'bypass') continue;
      await send([change], async () => {
        const requests = [
          { method: 'PUT', users: payload.add },
          { method: 'DELETE', users: payload.remove },
        ];
        if (payload.removeFirst) requests.reverse();
        for (const { method, users } of requests) {
          if (users.length === 0) continue;
          await octokit.request(`${method} ${BYPASS_PATH}`, { owner, repo, users });
        }
      });
    }
    return outcomes;
  },
};
