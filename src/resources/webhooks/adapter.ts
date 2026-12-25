/** The webhooks of a repository and of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { paginateAll } from '../../transports/rest.js';
import { blockedForPersonalAccount } from '../organization-family.js';
import { unmadeInOrganization, unmadeInRepository } from '../refusals.js';
import { applyWebhooks } from './apply.js';
import { readHook } from './model.js';
import { planWebhooks } from './plan.js';
import type { WebhookPayload } from './apply.js';
import type { RawHook } from './model.js';
import type { Octokit } from '@octokit/rest';
import type {
  ExistingWebhook,
  OnReadError,
  ResourceAdapter,
  WebhookPolicy,
} from '../../types/index.js';

interface Observed {
  webhooks: ExistingWebhook[];
}

interface OrganizationObserved {
  organizationWebhooks: ExistingWebhook[];
}

const PREFIX = 'webhooks.';
const ORGANIZATION_PREFIX = 'organization.webhooks.';
const PATH = '/repos/{owner}/{repo}/hooks';
const ORGANIZATION_PATH = '/orgs/{org}/hooks';

async function readHooks(
  octokit: Octokit,
  path: string,
  params: Record<string, string>,
  onError: OnReadError,
): Promise<ExistingWebhook[] | typeof UNREADABLE> {
  try {
    const listed = (await paginateAll(octokit, `GET ${path}`, params)) as RawHook[];
    return listed.map(readHook);
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/** Only the webhooks the policy names are changed. */
export const webhooks: ResourceAdapter<'repository', WebhookPolicy[], Observed, WebhookPayload> = {
  id: 'webhooks',
  scope: 'repository',
  keys: [PREFIX],
  after: [],
  requires: [],

  declared: (policy) => (policy.webhooks?.length ? policy.webhooks : undefined),

  observe: {
    parts: ['webhooks'],
    async read({ octokit, owner, repo, failed }) {
      const hooks = await readHooks(octokit, PATH, { owner, repo: repo.name }, (error) =>
        failed?.(PREFIX, error),
      );
      return { webhooks: hooks };
    },
  },

  plan: ({ declared, observed }) => planWebhooks(declared, observed.webhooks, PREFIX),

  apply: ({ octokit, owner, repo }, changes) =>
    applyWebhooks(
      octokit,
      { path: PATH, params: { owner, repo }, unmade: unmadeInRepository },
      changes,
    ),
};

export const organizationWebhooks: ResourceAdapter<
  'organization',
  WebhookPolicy[],
  OrganizationObserved,
  WebhookPayload
> = {
  id: 'organization_webhooks',
  scope: 'organization',
  keys: [ORGANIZATION_PREFIX],
  after: [],
  requires: [],

  declared: (policy) => (policy.webhooks?.length ? policy.webhooks : undefined),

  observe: {
    parts: ['organizationWebhooks'],
    async read({ octokit, owner, failed }) {
      const hooks = await readHooks(octokit, ORGANIZATION_PATH, { org: owner }, (error) =>
        failed?.(ORGANIZATION_PREFIX, error),
      );
      return { organizationWebhooks: hooks };
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind === 'user') {
      return blockedForPersonalAccount(
        planWebhooks(declared, undefined, ORGANIZATION_PREFIX),
        owner,
        'webhook',
      );
    }
    return planWebhooks(declared, observed.organizationWebhooks, ORGANIZATION_PREFIX);
  },

  apply: ({ octokit, owner }, changes) =>
    applyWebhooks(
      octokit,
      { path: ORGANIZATION_PATH, params: { org: owner }, unmade: unmadeInOrganization },
      changes,
    ),
};
