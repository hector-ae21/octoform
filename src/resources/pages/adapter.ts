/** The GitHub Pages site of a repository. */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { errorStatus } from '../../transports/errors.js';
import { describeError } from '../outcomes.js';
import { unmadeInRepository } from '../refusals.js';
import { certificateReady, planPages } from './plan.js';
import type {
  ChangeOutcome,
  ExistingPages,
  OnReadError,
  PagesBody,
  PagesPayload,
  PagesPolicy,
  PlannedChange,
  RepoState,
  ResourceAdapter,
  UnattributedOutcome,
} from '../../types/index.js';

interface Declared {
  pages: PagesPolicy;
  /** The name the default branch is declared to have. */
  renamedTo?: string;
}

interface Observed {
  pages: ExistingPages | false;
  /** Read for `ensure_branches`, and absent when the policy ensures none. */
  branches?: Record<string, boolean>;
}

/** The routes are held in variables so their typing does not fix the parameters here. */
const PATH: string = '/repos/{owner}/{repo}/pages';

interface ListedSite {
  build_type?: ExistingPages['build_type'] | null;
  source?: ExistingPages['source'];
  cname?: string | null;
  https_enforced?: boolean;
  https_certificate?: { state?: string };
}

async function fetchSite(octokit: Octokit, owner: string, repo: string): Promise<ExistingPages> {
  const { data } = await octokit.request(`GET ${PATH}`, { owner, repo });
  const { build_type, source, cname, https_enforced, https_certificate } = data as ListedSite;
  return {
    ...(build_type ? { build_type } : {}),
    ...(source ? { source: { branch: source.branch, path: source.path } } : {}),
    cname: cname ?? null,
    ...(https_enforced === undefined ? {} : { https_enforced }),
    ...(https_certificate?.state ? { certificate: https_certificate.state } : {}),
  };
}

/**
 * A missing site and a token that may not see it both answer 404, so the answer
 * means "no site" only when the repository does not say it has one.
 */
async function readSite(
  octokit: Octokit,
  owner: string,
  repo: RepoState,
  onError: OnReadError,
): Promise<ExistingPages | false | typeof UNREADABLE> {
  try {
    return await fetchSite(octokit, owner, repo.name);
  } catch (error) {
    if (errorStatus(error) === 404 && repo.has_pages !== true) return false;
    onError(error);
    return UNREADABLE;
  }
}

/** Statuses GitHub refuses an update with. */
const REFUSALS: ReadonlySet<number> = new Set([400, 404, 409, 422]);

/** A refusal of HTTPS for a domain without a certificate is a matter of time. */
async function unmadeHttps(
  { octokit, owner, repo }: { octokit: Octokit; owner: string; repo: string },
  body: PagesBody,
  error: unknown,
): Promise<UnattributedOutcome> {
  if (body.https_enforced === true && REFUSALS.has(errorStatus(error) ?? 0)) {
    const site = await fetchSite(octokit, owner, repo).catch(() => undefined);
    if (site?.cname && !certificateReady(site)) {
      return {
        outcome: 'blocked',
        error: `the certificate of ${site.cname} is not ready, so run again later: ${describeError(error)}`,
        blockedCode: 'conflict.state',
      };
    }
  }
  return unmadeInRepository(error);
}

/** One request for each kind of change, in the order they have to be made. */
const REQUESTS: ReadonlyArray<readonly [PagesPayload['kind'], 'POST' | 'PUT' | 'DELETE']> = [
  ['create', 'POST'],
  ['remove', 'DELETE'],
  ['source', 'PUT'],
  ['domain', 'PUT'],
  ['https', 'PUT'],
];

export const pages: ResourceAdapter<'repository', Declared, Observed, PagesPayload> = {
  id: 'pages',
  scope: 'repository',
  keys: ['pages', 'pages.'],
  after: ['default_branch', 'ensure_branches'],
  requires: [
    ...['pages', 'pages.build', 'pages.source'].map((dependent) => ({
      dependent,
      requires: 'ensure_branches.',
      because: 'it publishes a branch that was not created',
    })),
    { dependent: 'pages.', requires: 'pages', because: 'the site was not created' },
    {
      dependent: 'pages.https_enforced',
      requires: 'pages.domain',
      because: 'the domain was not set',
    },
  ],

  declared: ({ pages: policy, default_branch }) => {
    if (!policy || !Object.values(policy).some(isManaged)) return undefined;
    const renamedTo = default_branch?.name;
    return { pages: policy, ...(isManaged(renamedTo) ? { renamedTo } : {}) };
  },

  observe: {
    parts: ['pages', 'branches'],
    async read({ octokit, owner, repo, failed }) {
      return {
        pages: await readSite(octokit, owner, repo, (error) => {
          failed?.('pages', error);
          failed?.('pages.', error);
        }),
      };
    },
  },

  plan({ declared, observed, target }) {
    const name = declared.renamedTo;
    const { branches } = observed;
    const exists = (branch: string): boolean =>
      target.default_branch === branch || (branches !== UNREADABLE && branches?.[branch] === true);
    return planPages(
      declared.pages,
      observed.pages,
      target,
      name === undefined ? undefined : { name, exists: exists(name) },
    );
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes: ChangeOutcome[] = [];
    for (const [kind, method] of REQUESTS) {
      const group = changes.filter(
        (change: PlannedChange<PagesPayload>) => change.payload?.kind === kind,
      );
      if (group.length === 0) continue;
      const body: PagesBody = Object.assign(
        {},
        ...group.map(({ payload }) => (payload && 'body' in payload ? payload.body : {})),
      );
      let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
      try {
        const route: string = `${method} ${PATH}`;
        await octokit.request(route, { owner, repo, ...body });
      } catch (error) {
        result =
          kind === 'https'
            ? await unmadeHttps({ octokit, owner, repo }, body, error)
            : unmadeInRepository(error);
      }
      outcomes.push(...group.map(({ id }) => ({ id, ...result })));
    }
    return outcomes;
  },
};
