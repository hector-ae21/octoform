/** The Copilot code review settings of a repository. */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { blockedBy, readFailure } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { manages } from '../organization-family.js';
import { unmadeInRepository } from '../refusals.js';
import { errorStatus } from '../../transports/errors.js';
import type {
  CopilotCodeReviewPolicy,
  CopilotPolicy,
  ExistingCopilotCodeReview,
  Observation,
  RepoStructure,
  ResourceAdapter,
  UnattributedOutcome,
} from '../../types/index.js';

/** The route is held in a variable so its typing does not fix the parameters here. */
const PATH: string = '/repos/{owner}/{repo}/copilot/code-review/settings';

const PREFIX = 'copilot.code_review.';

/** The field of the request each key of the policy is sent as. */
const FIELDS = {
  effort: 'review_effort',
  severity_filter: 'severity_filter',
  custom_instructions: 'custom_instructions_enabled',
  mcp: 'mcp_enabled',
  cross_repo_context: 'cross_repo_context_enabled',
} as const satisfies Record<keyof CopilotCodeReviewPolicy, string>;

/** Settings that let the review reach further when turned on. */
const REACHING: ReadonlySet<string> = new Set(['mcp', 'cross_repo_context']);

type Observed = Required<Pick<RepoStructure, 'copilotCodeReview'>>;

type Payload = Record<string, unknown>;

async function readSettings(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<ExistingCopilotCodeReview | undefined> {
  const { data } = await octokit.request(`GET ${PATH}`, { owner, repo });
  const held = data as ExistingCopilotCodeReview;
  return held.review_effort && held.available_review_efforts ? held : undefined;
}

/** Only the keys the policy writes are changed. */
export const copilot: ResourceAdapter<'repository', CopilotPolicy, Observed, Payload> = {
  id: 'copilot',
  scope: 'repository',
  keys: ['copilot.'],
  after: [],
  requires: [],

  declared: ({ copilot: declared }) => (declared && manages(declared) ? declared : undefined),

  observe: {
    parts: ['copilotCodeReview'],
    async read({ octokit, owner, repo, failed }) {
      let held: ExistingCopilotCodeReview | undefined;
      try {
        held = await readSettings(octokit, owner, repo.name);
      } catch (error) {
        const { code, reason } = readFailure(error);
        const status = errorStatus(error);
        failed?.(PREFIX, {
          code,
          reason:
            status === 403 || status === 404
              ? `${reason}; Copilot code review is not available to this repository, or the token may not read it`
              : reason,
        });
      }
      return { copilotCodeReview: held ?? UNREADABLE } as Observation<Observed>;
    },
  },

  plan: ({ declared, observed }) =>
    drafted<Payload>((draft) => {
      const held = observed.copilotCodeReview;
      for (const [name, field] of Object.entries(FIELDS)) {
        const wanted = declared.code_review?.[name as keyof CopilotCodeReviewPolicy];
        if (!isManaged(wanted)) continue;
        const key = `${PREFIX}${name}`;
        const risk = REACHING.has(name) && wanted === true ? 'sensitive' : 'normal';
        if (held === UNREADABLE) {
          draft(key, UNREADABLE, wanted, {
            risk,
            operation: 'update',
            ...blockedBy('read.incomplete', 'could not read the Copilot code review settings'),
          });
          continue;
        }
        const current =
          field === 'review_effort' ? (held.review_effort.configured ?? 'inherit') : held[field];
        if (current === wanted) continue;
        const offered = held.available_review_efforts;
        const refused =
          field === 'review_effort' && wanted !== 'inherit' && !offered.includes(String(wanted));
        draft<Payload>(key, current, wanted, {
          risk,
          operation: 'update',
          ...(refused
            ? blockedBy(
                'unsupported.value',
                `GitHub offers this repository these review efforts: ${offered.join(', ')}`,
              )
            : { payload: { [field]: wanted } }),
        });
      }
    }),

  async apply({ octokit, owner, repo }, changes) {
    let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
    try {
      const body = Object.assign({}, ...changes.map(({ payload }) => payload)) as Payload;
      await octokit.request(`PATCH ${PATH}`, { owner, repo, ...body });
    } catch (error) {
      result = unmadeInRepository(error);
    }
    return changes.map(({ id }) => ({ id, ...result }));
  },
};
