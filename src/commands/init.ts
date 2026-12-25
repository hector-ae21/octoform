/**
 * Writes a starting configuration from what an account already has, so that
 * planning with it proposes nothing.
 */

import { existsSync, lstatSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { renderGenerated, withoutTokens } from '../config/generate.js';
import { createFile } from '../config/replace-file.js';
import { ConfigError, loadConfigWithOverrides } from '../config/resolve.js';
import { DEFAULT_CONCURRENCY, mapWithConcurrency } from '../core/concurrency.js';
import { sameName } from '../core/names.js';
import { detectOwnerKind, listRepos } from '../github/client.js';
import { external } from '../report/format.js';
import { planCommand } from '../report/init.js';
import { RESOURCES } from '../resources/index.js';
import { readTeams } from '../resources/teams/read.js';
import { StoppedError } from '../transports/errors.js';
import { withinEveryLimit } from '../transports/resilience.js';
import { planOwner } from './plan.js';
import type {
  AdoptedPolicies,
  Adoption,
  AdoptionContexts,
  Change,
  GeneratedConfig,
  InitOmission,
  InitOptions,
  InitResult,
  Omission,
  OrganizationPolicy,
  OwnerKind,
  OwnerScope,
  PlanResult,
  RepoState,
  ResourceScope,
} from '../types/index.js';
import type { Octokit } from '@octokit/rest';

/** How many times the generated file is planned before giving up on it. */
const ROUNDS = 3;

/** No file was written: planning the generated configuration still proposes changes. */
export class GeneratedPlanError extends Error {
  readonly code = 'config.not-written';
}

function alreadyThere(path: string): ConfigError {
  return new ConfigError(
    `${external(path)} already exists. init does not overwrite: choose another --out.`,
    'config.not-written',
  );
}

/**
 * Refuse a path that holds something, a link that leads nowhere included.
 *
 * @throws ConfigError when the path is taken.
 */
export function refuseExisting(path: string): void {
  if (existsSync(path) || lstatSync(path, { throwIfNoEntry: false }) !== undefined) {
    throw alreadyThere(path);
  }
}

/** The repositories asked for, or all of them. */
function selectRepositories(
  owner: string,
  all: readonly RepoState[],
  names: readonly string[] | undefined,
): RepoState[] {
  if (names === undefined) return [...all];
  const unknown = names.find((name) => !all.some((repo) => sameName(repo.name, name)));
  if (unknown !== undefined) {
    throw new ConfigError(
      `--repo "${external(unknown)}": no repository by that name in ${external(owner)}.`,
      'config.unknown-selection',
    );
  }
  return all.filter((repo) => names.some((name) => sameName(repo.name, name)));
}

/** Whether the configuration accepts a declaration on its own. */
function accepted(path: string, block: object, owner: string): boolean {
  const text = JSON.stringify({ version: 1, owners: { [owner]: block } });
  try {
    loadConfigWithOverrides(path, new Map([[path, text]]));
    return true;
  } catch (error) {
    if (error instanceof ConfigError) return false;
    throw error;
  }
}

/** Ask every family of a scope, keeping what the configuration accepts. */
async function adopt<S extends ResourceScope>(
  scope: S,
  context: AdoptionContexts[S],
  fits: (family: string, value: unknown) => boolean,
): Promise<{ policy: AdoptedPolicies[S]; omitted: Omission[] }> {
  const policy: Record<string, unknown> = {};
  const omitted: Omission[] = [];
  const prefix = scope === 'organization' ? 'organization.' : '';
  for (const adapter of RESOURCES.scopes[scope]) {
    const found: Adoption<AdoptedPolicies[S]> | undefined = await adapter.adopt?.(context);
    if (!found) continue;
    omitted.push(...(found.omitted ?? []));
    for (const [key, held] of Object.entries(found.policy ?? {})) {
      const family = `${prefix}${key}`;
      const value = withoutTokens(held, family, omitted);
      if (fits(key, value)) policy[key] = value;
      else omitted.push({ family, reason: 'holds a value the configuration does not accept' });
    }
  }
  return { policy: policy as AdoptedPolicies[S], omitted };
}

/** The slug of each team, read once. */
function teamSlugsOf(
  octokit: Octokit,
  owner: string,
  kind: OwnerKind,
): () => Promise<ReadonlyMap<number, string> | undefined> {
  let asked: Promise<ReadonlyMap<number, string> | undefined> | undefined;
  return () => {
    asked ??= (kind === 'org' ? readTeams(octokit, owner) : Promise.resolve(undefined)).then(
      (teams) => teams && new Map(Object.values(teams).map((team) => [team.id, team.slug])),
    );
    return asked;
  };
}

/** Read every selected repository and the organization into a first configuration. */
async function gather(
  octokit: Octokit,
  options: InitOptions,
  path: string,
): Promise<GeneratedConfig> {
  const { owner } = options;
  const include = new Set(options.include);
  const kind = await detectOwnerKind(octokit, owner);
  const selected = selectRepositories(
    owner,
    await listRepos(octokit, owner, kind),
    options.repos,
  ).sort((a, b) => a.name.localeCompare(b.name));
  const teamSlugs = teamSlugsOf(octokit, owner, kind);
  const content: GeneratedConfig = {
    repositories: new Map(),
    omitted: [],
    archived: selected.filter((repo) => repo.archived).map((repo) => repo.name),
    unread: [],
  };

  const read = await mapWithConcurrency(
    selected.filter((repo) => !repo.archived),
    DEFAULT_CONCURRENCY,
    async (repo) => {
      try {
        const context = { octokit, owner, ownerKind: kind, repo, include, teamSlugs };
        const found = await adopt('repository', context, (family, value) =>
          accepted(path, { repos: { [repo.name]: { [family]: value } } }, owner),
        );
        return { name: repo.name, ...found };
      } catch (error) {
        if (error instanceof StoppedError) throw error;
        return { name: repo.name, message: (error as Error).message };
      }
    },
  );
  for (const found of read) {
    if (found.message !== undefined) {
      content.unread.push({ repository: found.name, message: found.message });
      continue;
    }
    content.repositories.set(found.name, found.policy);
    content.omitted.push(...found.omitted.map((entry) => ({ repository: found.name, ...entry })));
  }

  if (kind === 'org') {
    const context = { octokit, owner, include, teamSlugs };
    const found = await adopt('organization', context, (family, value) =>
      accepted(path, { organization: { [family]: value } }, owner),
    );
    content.organization = found.policy;
    content.omitted.push(...found.omitted);
  }
  return content;
}

/** Why the plan of a generated declaration is not empty, in plain words. */
function reasonOf(change: Change): string {
  return change.blocked ?? `planning it would still change ${change.key}`;
}

/**
 * Take out of the configuration every family the plan names, and every
 * repository it could not read.
 *
 * @returns Whether anything was taken out.
 */
function remove(content: GeneratedConfig, result: PlanResult): boolean {
  let removed = false;
  for (const { repo, message } of result.errors) {
    if (!content.repositories.delete(repo)) continue;
    content.unread.push({ repository: repo, message });
    content.omitted = content.omitted.filter((entry) => entry.repository !== repo);
    removed = true;
  }
  for (const change of [...result.changes, ...result.blocked]) {
    const segments = change.key.split('.');
    const organization = change.repo === undefined;
    const named = organization ? segments[1] : segments[0];
    const family = named === 'membership' ? 'teams' : (named ?? '');
    const policy = (
      organization ? content.organization : content.repositories.get(change.repo as string)
    ) as Record<string, unknown> | undefined;
    if (policy?.[family] === undefined) continue;
    delete policy[family];
    const omission: InitOmission = {
      ...(organization ? {} : { repository: change.repo as string }),
      family: organization ? `organization.${family}` : family,
      reason: reasonOf(change),
    };
    content.omitted.push(omission);
    removed = true;
  }
  return removed;
}

function loadScope(path: string, text: string): OwnerScope {
  const [scope] = loadConfigWithOverrides(path, new Map([[path, text]])).config.owners;
  return scope as OwnerScope;
}

/**
 * Plan the configuration against GitHub, taking out what does not come back
 * empty, until nothing is proposed.
 *
 * @returns The text of the file.
 * @throws GeneratedPlanError when it is still not empty after the last round.
 */
async function settle(
  octokit: Octokit,
  options: InitOptions,
  path: string,
  content: GeneratedConfig,
): Promise<string> {
  for (let round = 0; round < ROUNDS; round++) {
    const text = renderGenerated(options.owner, content, {
      shared: options.repos === undefined && content.unread.length === 0,
      plan: planCommand(options.path),
    });
    const scope = loadScope(path, text);
    const result = await planOwner(
      octokit,
      scope,
      { repos: [...content.repositories.keys()], organization: scope.organization !== undefined },
      { quiet: true, reuseReads: true },
    );
    if (result.changes.length + result.blocked.length + result.errors.length === 0) return text;
    if (!remove(content, result)) break;
  }
  throw new GeneratedPlanError(
    'No file was written: planning the generated configuration still proposes changes.',
  );
}

/**
 * Write a configuration that declares what an account already has. Only reads
 * GitHub.
 *
 * Archived repositories are left out. A repository that cannot be read is left
 * out and listed in `unread`. What cannot be read back exactly is left out and
 * listed in `omitted`, and as a comment in the file.
 *
 * @throws ConfigError when something is at the path already, or a repository
 *   asked for does not exist.
 * @throws GeneratedPlanError when the plan of the file cannot be made empty.
 * @throws StoppedError when a read met the rate limit or a token no longer
 *   accepted.
 */
export async function initConfig(octokit: Octokit, options: InitOptions): Promise<InitResult> {
  refuseExisting(options.path);
  const path = resolvePath(options.path);
  const { content, text } = await withinEveryLimit(async () => {
    const content = await gather(octokit, options, path);
    return { content, text: await settle(octokit, options, path, content) };
  });
  try {
    createFile(path, text, 0o644);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw alreadyThere(options.path);
    throw new ConfigError(
      `Cannot write ${external(options.path)}: ${external((error as Error).message)}`,
      'config.not-written',
    );
  }
  return {
    owner: options.owner,
    path: options.path,
    repositories: [...content.repositories.keys()].sort((a, b) => a.localeCompare(b)),
    organization: Object.keys((content.organization ?? {}) as OrganizationPolicy).length > 0,
    archived: content.archived,
    unread: content.unread,
    omitted: content.omitted,
  };
}
