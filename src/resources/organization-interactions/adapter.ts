/** The pull request creation cap of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { blockedForPersonalAccount, manages } from '../organization-family.js';
import {
  fetchCap,
  planPullRequestCap,
  pullRequestCapBody,
  readCapResource,
  unmadeCap,
} from '../pull-request-cap.js';
import { unmadeInOrganization } from '../refusals.js';
import type { PullRequestCapPayload } from '../pull-request-cap.js';
import type {
  Observation,
  OrganizationInteractionsPolicy,
  OrganizationState,
  ResourceAdapter,
  UnattributedOutcome,
} from '../../types/index.js';

/** The route is held in a variable so its typing does not fix the parameters here. */
const PATH: string = '/orgs/{org}/interaction-limits/pulls/creation-cap';

const PREFIX = 'organization.interactions.pull_request_cap.';

type Observed = Required<Pick<OrganizationState, 'pullRequestCap'>>;

function planned(
  declared: OrganizationInteractionsPolicy,
  held: Observation<Observed>['pullRequestCap'],
): ReturnType<typeof drafted<PullRequestCapPayload>> {
  return drafted<PullRequestCapPayload>((draft) => {
    planPullRequestCap(PREFIX, declared.pull_request_cap ?? {}, held, draft);
  });
}

/** Only the keys the policy writes are changed. */
export const organizationInteractions: ResourceAdapter<
  'organization',
  OrganizationInteractionsPolicy,
  Observed,
  PullRequestCapPayload
> = {
  id: 'organization_interactions',
  scope: 'organization',
  keys: ['organization.interactions.'],
  after: [],
  requires: [],

  declared: ({ interactions }) =>
    interactions && manages(interactions) ? interactions : undefined,

  observe: {
    parts: ['pullRequestCap'],
    async read({ octokit, owner, failed }) {
      const pullRequestCap = await readCapResource(
        () => fetchCap(octokit, `GET ${PATH}`, { org: owner }),
        (error) => failed?.(PREFIX, error),
      );
      return { pullRequestCap } as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind !== 'user') return planned(declared, observed.pullRequestCap);
    return blockedForPersonalAccount(planned(declared, UNREADABLE), owner, 'interaction');
  },

  async apply({ octokit, owner }, changes) {
    let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
    try {
      await octokit.request(`PATCH ${PATH}`, { org: owner, ...pullRequestCapBody(changes) });
    } catch (error) {
      result = unmadeCap(error, unmadeInOrganization);
    }
    return changes.map(({ id }) => ({ id, ...result }));
  },
};
