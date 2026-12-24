/**
 * The profile and member settings of an organization, one family because they
 * are written through one request.
 */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { describeError } from '../outcomes.js';
import { ORGANIZATION_FIELDS, declaredOrganization } from './fields.js';
import { getOrganizationDetail } from './read.js';
import type { OrganizationPolicy, ResourceAdapter, SettingValue } from '../../types/index.js';

interface Observed {
  settings: Record<string, SettingValue>;
}

/**
 * Settings that decide something about every repository the organisation owns,
 * including the ones the configuration says nothing about.
 *
 * Lowering the base permission takes access away from people who never
 * appeared in any repository's policy, and turning creation off changes what
 * the whole organisation can do tomorrow. Neither belongs in the same bucket
 * as a description.
 */
const REACHES_EVERY_REPOSITORY: ReadonlySet<string> = new Set([
  'organization.members.base_permission',
  'organization.members.create_repositories',
  'organization.members.create_public_repositories',
  'organization.members.create_private_repositories',
  'organization.members.create_internal_repositories',
  'organization.members.fork_private_repositories',
  'organization.members.web_commit_signoff_required',
  'organization.members.deploy_keys_enabled',
]);

/**
 * Declared by any organization policy, so the settings are read whichever part
 * of the organization a policy is about.
 */
export const organizationSettings: ResourceAdapter<
  'organization',
  OrganizationPolicy,
  Observed,
  unknown
> = {
  id: 'organization_settings',
  scope: 'organization',
  keys: ['organization.profile.', 'organization.members.'],
  after: [],
  requires: [],

  declared: (policy) => policy,

  observe: {
    parts: ['settings'],
    async read({ octokit, owner }) {
      return { settings: (await getOrganizationDetail(octokit, owner)) ?? UNREADABLE };
    },
  },

  plan({ declared, observed, owner, options }) {
    return drafted((draft) => {
      for (const [key, wanted] of declaredOrganization(declared)) {
        if (!isManaged(wanted)) continue;
        const risk = REACHES_EVERY_REPOSITORY.has(key) ? 'sensitive' : 'normal';

        if (options.ownerKind === 'user') {
          draft(key, null, wanted, {
            risk,
            blocked: `"${owner}" is a personal account, which has none of the organisation settings`,
          });
          continue;
        }

        const held = observed.settings === UNREADABLE ? undefined : observed.settings[key];
        if (held === undefined) {
          draft(key, UNREADABLE, wanted, {
            risk,
            blocked: 'could not read the current organisation settings',
          });
          continue;
        }
        if (held === UNREADABLE) {
          draft(key, held, wanted, {
            risk,
            blocked: 'current value could not be read, so the change was not attempted',
          });
          continue;
        }
        if (same(held, wanted)) continue;

        draft(key, held, wanted, { risk });
      }
    });
  },

  async apply({ octokit, owner }, changes) {
    const settings = changes.filter((change) => ORGANIZATION_FIELDS[change.key] !== undefined);
    if (settings.length === 0) return [];

    const body: Record<string, unknown> = {};
    for (const change of settings) body[ORGANIZATION_FIELDS[change.key] as string] = change.to;
    try {
      await octokit.request('PATCH /orgs/{org}', { org: owner, ...body });
      return settings.map(({ id }) => ({ id, outcome: 'applied' as const }));
    } catch (error) {
      const message = describeError(error);
      return settings.map(({ id }) => ({ id, outcome: 'failed' as const, error: message }));
    }
  },
};

/** Unset and empty string are the same absence, the way they are on a repository. */
function same(current: unknown, wanted: unknown): boolean {
  if ((current === '' || current === null) && (wanted === '' || wanted === null)) return true;
  return current === wanted;
}
