/** The settings of an organization itself, and what GitHub calls each one. */

import type { OrganizationPolicy } from '../../types/index.js';

/** Every setting of the organization itself, by the key a change carries. */
export const ORGANIZATION_KEYS: readonly string[] = [
  'organization.profile.name',
  'organization.profile.description',
  'organization.profile.company',
  'organization.profile.website',
  'organization.profile.location',
  'organization.profile.email',
  'organization.profile.twitter_username',
  'organization.members.base_permission',
  'organization.members.create_repositories',
  'organization.members.create_public_repositories',
  'organization.members.create_private_repositories',
  'organization.members.create_internal_repositories',
  'organization.members.fork_private_repositories',
  'organization.members.create_pages',
  'organization.members.create_public_pages',
  'organization.members.create_private_pages',
  'organization.members.web_commit_signoff_required',
  'organization.members.deploy_keys_enabled',
  'organization.members.organization_projects',
  'organization.members.repository_projects',
];

/**
 * The field each key is read from and written to, which is the same field in
 * both directions for every one of them.
 *
 * `website` is the exception in name only: GitHub calls it `blog`, and the
 * configuration does not, because nothing about it is a blog.
 */
export const ORGANIZATION_FIELDS: Readonly<Record<string, string>> = {
  'organization.profile.name': 'name',
  'organization.profile.description': 'description',
  'organization.profile.company': 'company',
  'organization.profile.website': 'blog',
  'organization.profile.location': 'location',
  'organization.profile.email': 'email',
  'organization.profile.twitter_username': 'twitter_username',
  'organization.members.base_permission': 'default_repository_permission',
  'organization.members.create_repositories': 'members_can_create_repositories',
  'organization.members.create_public_repositories': 'members_can_create_public_repositories',
  'organization.members.create_private_repositories': 'members_can_create_private_repositories',
  'organization.members.create_internal_repositories': 'members_can_create_internal_repositories',
  'organization.members.fork_private_repositories': 'members_can_fork_private_repositories',
  'organization.members.create_pages': 'members_can_create_pages',
  'organization.members.create_public_pages': 'members_can_create_public_pages',
  'organization.members.create_private_pages': 'members_can_create_private_pages',
  'organization.members.web_commit_signoff_required': 'web_commit_signoff_required',
  'organization.members.deploy_keys_enabled': 'deploy_keys_enabled_for_repositories',
  'organization.members.organization_projects': 'has_organization_projects',
  'organization.members.repository_projects': 'has_repository_projects',
};

/** What a policy declares, flattened onto the keys a change carries. */
export function declaredOrganization(policy: OrganizationPolicy): Map<string, unknown> {
  const declared = new Map<string, unknown>();
  for (const [group, values] of [
    ['profile', policy.profile],
    ['members', policy.members],
  ] as const) {
    for (const [name, value] of Object.entries(values ?? {})) {
      declared.set(`organization.${group}.${name}`, value);
    }
  }
  return declared;
}
