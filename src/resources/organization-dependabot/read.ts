/** What GitHub holds of an organization's Dependabot configuration. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { includesName } from '../../core/names.js';
import { DEPENDABOT_SECRETS, readOrganizationSecrets } from '../organization-secrets.js';
import { lookUpRepositories } from '../selected-repositories.js';
import { ACCESS_PATH } from './endpoints.js';
import type {
  ExistingDependabotAccess,
  ExistingRepositoryRef,
  OrganizationDependabotPolicy,
  OrganizationState,
} from '../../types/index.js';

type Failed = (claim: string, error: unknown) => void;

const KEY = 'organization.dependabot.';

const PAGE_SIZE = 100;

/** Read what the policy declares. A member that could not be read is left out. */
export async function readOrganizationDependabot(
  octokit: Octokit,
  org: string,
  declared: OrganizationDependabotPolicy,
  failed?: Failed,
): Promise<OrganizationState> {
  const state: OrganizationState = {};
  if (declared.default_level || declared.repositories) {
    const access = await readAccess(octokit, org, declared, failed);
    if (access) state.dependabotAccess = access;
  }
  if (Object.values(declared.secrets ?? {}).some(Boolean)) {
    const secrets = await readOrganizationSecrets(
      octokit,
      org,
      DEPENDABOT_SECRETS,
      declared.secrets ?? {},
      failed,
    );
    if (secrets !== UNREADABLE) state.dependabotSecrets = secrets;
  }

  /**
   * A name of the access list is looked up unless that list holds it, because
   * only a lookup tells whether the repository is public.
   */
  const ids = await lookUpRepositories(
    octokit,
    org,
    [
      ...(declared.repositories ?? []),
      ...Object.values(declared.secrets ?? {}).flatMap((secret) => secret?.repositories ?? []),
    ],
    [
      ...(state.dependabotAccess?.repositories ?? []),
      ...(state.dependabotSecrets ?? [])
        .flatMap(({ repositories }) => (Array.isArray(repositories) ? repositories : []))
        .filter(({ name }) => !includesName(declared.repositories ?? [], name)),
    ],
  );
  if (ids) state.dependabotRepositoryIds = ids;
  return state;
}

interface AccessPage {
  default_level?: 'public' | 'internal' | null;
  accessible_repositories?: Array<ExistingRepositoryRef | null>;
}

/**
 * The default level and the accessible repositories. The list is left out when a
 * page does not carry it, so that it is never read as empty.
 */
async function readAccess(
  octokit: Octokit,
  org: string,
  declared: OrganizationDependabotPolicy,
  failed: Failed | undefined,
): Promise<ExistingDependabotAccess | undefined> {
  try {
    const first = await readPage(octokit, org, 1);
    const access: ExistingDependabotAccess = { default_level: first.default_level ?? null };
    const repositories = await readEveryPage(octokit, org, first);
    if (repositories) access.repositories = repositories;
    else if (declared.repositories) {
      failed?.(`${KEY}repositories`, new Error('GitHub answered without the list'));
    }
    return access;
  } catch (error) {
    failed?.(`${KEY}default_level`, error);
    failed?.(`${KEY}repositories`, error);
    return undefined;
  }
}

async function readPage(octokit: Octokit, org: string, page: number): Promise<AccessPage> {
  const route: string = `GET ${ACCESS_PATH}`;
  const { data } = await octokit.request(route, { org, per_page: PAGE_SIZE, page });
  if (typeof data !== 'object' || data === null) {
    throw new Error('GitHub answered without the access');
  }
  return data as AccessPage;
}

/**
 * Pages are asked for by number until one is not full, because GitHub declares
 * no `Link` header for this route. A later page that brings nothing new ends the
 * read with an error, as a server that ignores the number would repeat for ever.
 *
 * @returns Nothing when a page does not carry the list.
 */
async function readEveryPage(
  octokit: Octokit,
  org: string,
  first: AccessPage,
): Promise<ExistingRepositoryRef[] | undefined> {
  const found = new Map<number, ExistingRepositoryRef>();
  let held = first;
  for (let page = 1; ; page += 1) {
    if (page > 1) held = await readPage(octokit, org, page);
    const listed = held.accessible_repositories;
    if (!Array.isArray(listed)) return undefined;
    const known = found.size;
    for (const repository of listed) {
      if (repository) found.set(repository.id, { id: repository.id, name: repository.name });
    }
    const full = listed.length >= PAGE_SIZE;
    if (page > 1 && found.size === known && (full || listed.some(Boolean))) {
      throw new Error('GitHub repeated a page of the accessible repositories');
    }
    if (!full) return [...found.values()];
  }
}
