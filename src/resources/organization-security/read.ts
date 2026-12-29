/** What GitHub holds of an organization's security settings. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey } from '../../core/names.js';
import { readAiScan } from '../ai-scan.js';
import { manages } from '../organization-family.js';
import { paginateAll } from '../../transports/rest.js';
import { lookUpRepositories, readRepositories } from '../selected-repositories.js';
import {
  AI_SCAN_KEY,
  AI_SCAN_PATH,
  CONFIGURATIONS_KEY,
  CONFIGURATIONS_PATH,
  DEFAULTS_PATH,
  IMMUTABLE_KEY,
  IMMUTABLE_PATH,
  IMMUTABLE_REPOSITORIES_PATH,
  PATTERNS_KEY,
  PATTERNS_PATH,
} from './endpoints.js';
import type {
  ExistingImmutableReleases,
  ExistingPatternOverride,
  ExistingPushPatterns,
  ExistingRepositoryRef,
  ExistingSecurityAttachment,
  ExistingSecurityConfiguration,
  OrganizationSecurityPolicy,
  OrganizationState,
} from '../../types/index.js';

type Failed = (claim: string, error: unknown) => void;

type Listed = Record<string, unknown> & {
  id: number;
  name: string;
  target_type?: ExistingSecurityConfiguration['target_type'];
};

/** Every configuration the organization can see, its own and the others. */
export async function listConfigurations(
  octokit: Octokit,
  org: string,
): Promise<ExistingSecurityConfiguration[]> {
  const listed = (await paginateAll(octokit, `GET ${CONFIGURATIONS_PATH}`, { org })) as Listed[];
  return listed.map(({ id, name, target_type, ...held }) => ({
    id,
    name,
    target_type: target_type ?? 'organization',
    held,
  }));
}

interface ListedDefault {
  default_for_new_repos: 'public' | 'private_and_internal' | 'all';
  configuration: { id: number };
}

async function readDefaults(
  octokit: Octokit,
  org: string,
): Promise<NonNullable<OrganizationState['securityDefaults']>> {
  const route: string = `GET ${DEFAULTS_PATH}`;
  const { data } = await octokit.request(route, { org });
  if (!Array.isArray(data)) throw new Error('GitHub answered without the defaults');
  const found: NonNullable<OrganizationState['securityDefaults']> = {};
  for (const { default_for_new_repos: kind, configuration } of data as ListedDefault[]) {
    const id = String(configuration.id);
    found[id] = found[id] === undefined || found[id] === kind ? kind : 'all';
  }
  return found;
}

async function readAttachments(
  octokit: Octokit,
  org: string,
  configurations: readonly ExistingSecurityConfiguration[],
): Promise<Record<string, ExistingSecurityAttachment[]>> {
  const found: Record<string, ExistingSecurityAttachment[]> = {};
  for (const { id } of configurations) {
    const listed = (await paginateAll(
      octokit,
      `GET ${CONFIGURATIONS_PATH}/{configuration_id}/repositories`,
      { org, configuration_id: id },
    )) as Array<{ status: string; repository: ExistingRepositoryRef }>;
    found[String(id)] = listed.map(({ status, repository }) => ({
      id: repository.id,
      name: repository.name,
      status,
    }));
  }
  return found;
}

async function readConfigurations(
  octokit: Octokit,
  org: string,
  declared: NonNullable<OrganizationSecurityPolicy['configurations']>,
  state: OrganizationState,
  failed: Failed | undefined,
): Promise<void> {
  let configurations: ExistingSecurityConfiguration[];
  try {
    configurations = await listConfigurations(octokit, org);
  } catch (error) {
    failed?.(CONFIGURATIONS_KEY, error);
    return;
  }
  state.securityConfigurations = configurations;
  if (declared.some(({ default_for: kind, mode }) => kind && mode !== 'absent')) {
    try {
      state.securityDefaults = await readDefaults(octokit, org);
    } catch (error) {
      failed?.(CONFIGURATIONS_KEY, error);
    }
  }
  if (declared.some(({ repositories, mode }) => repositories && mode !== 'absent')) {
    try {
      state.securityAttachments = await readAttachments(octokit, org, configurations);
    } catch (error) {
      failed?.(CONFIGURATIONS_KEY, error);
    }
  }
}

async function readImmutableReleases(
  octokit: Octokit,
  org: string,
  declared: NonNullable<OrganizationSecurityPolicy['immutable_releases']>,
  failed: Failed | undefined,
): Promise<ExistingImmutableReleases | undefined> {
  const route: string = `GET ${IMMUTABLE_PATH}`;
  let enforced: ExistingImmutableReleases['enforced_repositories'];
  try {
    const { data } = await octokit.request(route, { org });
    const answer = (data as Partial<ExistingImmutableReleases>).enforced_repositories;
    if (answer === undefined) throw new Error('GitHub answered without the policy');
    enforced = answer;
  } catch (error) {
    failed?.(IMMUTABLE_KEY, error);
    return undefined;
  }
  if (enforced !== 'selected' || !declared.repositories) return { enforced_repositories: enforced };
  const repositories = await readRepositories(
    octokit,
    IMMUTABLE_REPOSITORIES_PATH,
    { org },
    (error) => failed?.(`${IMMUTABLE_KEY}repositories`, error),
  );
  return {
    enforced_repositories: enforced,
    ...(repositories === UNREADABLE ? {} : { repositories }),
  };
}

interface ListedOverride {
  token_type: string;
  custom_pattern_version?: string | null;
  setting?: ExistingPatternOverride['setting'];
}

interface ListedPatterns {
  pattern_config_version?: string | null;
  provider_pattern_overrides?: ListedOverride[];
  custom_pattern_overrides?: ListedOverride[];
}

const overrides = (listed: ListedOverride[] = []): Record<string, ExistingPatternOverride> =>
  Object.fromEntries(
    listed.map(({ token_type: type, custom_pattern_version: version, setting }) => [
      type,
      { ...(setting ? { setting } : {}), ...(version ? { version } : {}) },
    ]),
  );

/** The pattern settings and the version a write of them has to name. */
export async function fetchPatterns(octokit: Octokit, org: string): Promise<ExistingPushPatterns> {
  const route: string = `GET ${PATTERNS_PATH}`;
  const { data } = await octokit.request(route, { org });
  const answer = data as ListedPatterns;
  if (!Array.isArray(answer.provider_pattern_overrides)) {
    throw new Error('GitHub answered without the patterns');
  }
  return {
    version: answer.pattern_config_version ?? null,
    provider: overrides(answer.provider_pattern_overrides),
    custom: overrides(answer.custom_pattern_overrides),
  };
}

/** Read what the policy declares. A member that could not be read is left out. */
export async function readOrganizationSecurity(
  octokit: Octokit,
  org: string,
  declared: OrganizationSecurityPolicy,
  failed?: Failed,
): Promise<OrganizationState> {
  const state: OrganizationState = {};
  const { configurations, immutable_releases: immutable } = declared;
  if (configurations?.length) {
    await readConfigurations(octokit, org, configurations, state, failed);
  }
  if (immutable) {
    const held = await readImmutableReleases(octokit, org, immutable, failed);
    if (held) state.immutableReleases = held;
  }
  if (Object.keys(declared.push_protection_patterns ?? {}).length > 0) {
    try {
      state.pushPatterns = await fetchPatterns(octokit, org);
    } catch (error) {
      failed?.(PATTERNS_KEY, error);
    }
  }

  if (manages(declared.ai_scan)) {
    const held = await readAiScan(octokit, `GET ${AI_SCAN_PATH}`, { org }, (error) =>
      failed?.(AI_SCAN_KEY, error),
    );
    if (held) state.securityAiScan = held;
  }

  const names = [
    ...(configurations ?? []).flatMap(({ repositories }) => repositories ?? []),
    ...(immutable?.repositories ?? []),
  ];
  const stored = [
    ...Object.values(state.securityAttachments ?? {}).flat(),
    ...(state.immutableReleases?.repositories ?? []),
  ];
  const unique = [...new Map(names.map((name) => [nameKey(name), name])).values()];
  const ids = await lookUpRepositories(octokit, org, unique, stored);
  if (ids) state.securityRepositoryIds = ids;
  return state;
}
