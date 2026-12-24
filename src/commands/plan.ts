import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType, resolvePolicy } from '../config/resolve.js';
import { includesName, sameName } from '../core/names.js';
import {
  authenticatedLogin,
  detectOwnerKind,
  detectRulesetCapability,
  getRepoDetail,
  listRepos,
  readPropertyValues,
} from '../github/client.js';
import { capability } from '../github/capabilities.js';
import { DEFAULT_CONCURRENCY, mapWithConcurrency } from '../core/concurrency.js';
import { planRepo } from '../core/plan.js';
import { planOrganization } from '../core/organization.js';
import { linkToOrganization, observeResources } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import { formatChange, groupByRepo, printable } from '../report/format.js';
import type {
  Change,
  OrganizationPolicy,
  OrganizationState,
  OwnerScope,
  PlanResult,
  PlanSelector,
  PlanSummary,
  RepoState,
  SkippedRepository,
} from '../types/index.js';

export type { PlanResult } from '../types/index.js';

/**
 * Read-only. Says what `apply` would do, and just as importantly what it would
 * refuse to do and why.
 *
 * `quiet` suppresses the console report without changing what is computed or
 * returned: `apply` calls this to get the same diff without plan's own
 * "nothing was changed" framing, which would be actively wrong to print
 * moments before it changes something.
 */
export async function plan(
  octokit: Octokit,
  scope: OwnerScope,
  only?: PlanSelector,
  opts?: { quiet?: boolean },
): Promise<PlanResult> {
  const kind = await detectOwnerKind(octokit, scope.owner);
  /**
   * Read once for the whole run: every repository asks the same question of
   * it, and the answer cannot change while the run is in progress.
   */
  const actor = await authenticatedLogin(octokit);
  const all = await listRepos(octokit, scope.owner, kind);

  const property = scope.classify?.property;
  const types =
    property && kind === 'org'
      ? await readPropertyValues(octokit, scope.owner, property)
      : new Map<string, string>();
  for (const repo of all) repo.type = types?.get(repo.name);
  /**
   * Without the values, a repository the configuration gives no type cannot be
   * resolved, unless there are no types for it to have.
   */
  const unresolved = (repo: RepoState): boolean =>
    types === undefined &&
    Object.keys(scope.types ?? {}).length > 0 &&
    repoType(scope, repo) === undefined;

  let targets = all.filter((r) => !isExcluded(scope, r.name));
  const { repo: onlyRepo, repos: onlyRepos, type: onlyType } = only ?? {};
  if (onlyRepo) targets = targets.filter((r) => sameName(r.name, onlyRepo));
  if (onlyRepos) targets = targets.filter((r) => includesName(onlyRepos, r.name));
  if (onlyType) {
    targets = targets.filter((r) => unresolved(r) || repoType(scope, r) === onlyType);
  }
  /**
   * Sorted so that two runs against unchanged remote state produce operations
   * in the same order regardless of the order GitHub's API happened to answer
   * in — ordering is part of the contract, not an accident of pagination.
   */
  targets = [...targets].sort((a, b) => a.name.localeCompare(b.name));

  const narrowed =
    only?.repo !== undefined || only?.type !== undefined || only?.repos !== undefined;
  const organization = (only?.organization ?? !narrowed) ? scope.organization : undefined;

  if (targets.length === 0 && !organization) {
    if (!opts?.quiet) console.log('No repositories match.');
    return { changes: [], blocked: [], errors: [], scanned: 0 };
  }

  /**
   * The organisation itself is planned before its repositories, and only when
   * a policy asks about it: reading it otherwise would spend a request to
   * compare nothing.
   */
  const organizationChanges = organization
    ? planOrganization(
        scope.owner,
        kind,
        kind === 'org' ? await readOrganization(octokit, scope.owner, organization) : undefined,
        organization,
        actor,
      )
    : [];

  const skipped: SkippedRepository[] = targets
    .filter(
      (repo) =>
        repo.archived && !unresolved(repo) && resolvePolicy(scope, repo).repo?.archived !== false,
    )
    .map((repo) => ({ repo: repo.name, reason: 'archived' }));
  const examined = targets.filter((repo) => !skipped.some((entry) => entry.repo === repo.name));

  const perRepo = await mapWithConcurrency<
    (typeof targets)[number],
    { repo: string; changes: Change[] } | { repo: string; error: string }
  >(examined, only?.concurrency ?? DEFAULT_CONCURRENCY, async (repo) => {
    if (unresolved(repo)) {
      return {
        repo: repo.name,
        error:
          'could not read the custom property values, so its type, and the policy that applies to it, cannot be resolved',
      };
    }
    try {
      const policy = resolvePolicy(scope, repo);
      const rulesetCapability =
        repo.visibility !== 'private' || !policy.rulesets?.length
          ? capability(
              'supported',
              'rulesets are always available on public repositories',
              'resource-state',
            )
          : await detectRulesetCapability(octokit, scope.owner, repo.name, repo.default_branch);
      const detail = await getRepoDetail(octokit, scope.owner, repo, policy);
      return {
        repo: repo.name,
        changes: planRepo(scope.owner, detail, policy, {
          rulesetCapability,
          ownerKind: kind,
          ...(actor === undefined ? {} : { actor }),
        }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { repo: repo.name, error: message };
    }
  });

  const changes: Change[] = [];
  const blocked: Change[] = [];
  const errors: PlanResult['errors'] = [];
  for (const change of organizationChanges) (change.blocked ? blocked : changes).push(change);
  for (const result of perRepo) {
    if ('error' in result) {
      errors.push({ repo: result.repo, message: result.error });
      continue;
    }
    for (const change of linkToOrganization(RESOURCES, organizationChanges, result.changes)) {
      (change.blocked ? blocked : changes).push(change);
    }
  }

  const result: PlanResult = {
    changes,
    blocked,
    errors,
    scanned: targets.length,
    ...(skipped.length === 0 ? {} : { skipped }),
  };
  if (!opts?.quiet) report(result);
  return result;
}

/** Gather the organisation, asking only about what the policy declares. */
async function readOrganization(
  octokit: Octokit,
  owner: string,
  policy: OrganizationPolicy,
): Promise<OrganizationState> {
  return (await observeResources(RESOURCES, 'organization', policy, { octokit, owner })) ?? {};
}

/**
 * Reduce a plan to the counts that matter, per repository rather than per
 * operation: a repository that both applied one setting and was blocked on
 * another is not "unchanged," and one this run could not even read is not
 * "matching" either — it counts as `failed`, distinct from both.
 */
export function summarizePlan(result: PlanResult): PlanSummary {
  const changedRepos = repositoriesIn(result.changes);
  const blockedRepos = repositoriesIn(result.blocked);
  const failedRepos = new Set(result.errors.map((e) => e.repo));
  const changed = changedRepos.size;
  const blockedOnly = [...blockedRepos].filter((repo) => !changedRepos.has(repo)).length;
  const failed = failedRepos.size;
  const skipped = result.skipped?.length ?? 0;
  const unchanged = Math.max(0, result.scanned - changed - blockedOnly - failed - skipped);
  return {
    scanned: result.scanned,
    changed,
    blocked: blockedOnly,
    blockedRepositories: blockedRepos.size,
    failed,
    unchanged,
    ...(skipped === 0 ? {} : { skipped }),
  };
}

function report(result: PlanResult): void {
  const { changes, blocked, errors, skipped = [] } = result;
  if (changes.length === 0 && blocked.length === 0 && errors.length === 0) {
    reportSkipped(skipped);
    console.log(
      `${result.scanned - skipped.length} repositories match the configuration. Nothing to do.`,
    );
    return;
  }

  if (changes.length > 0) {
    console.log(`${changes.length} change(s) across ${countRepos(changes)} repositories:\n`);
    for (const [repo, group] of groupByRepo(changes)) {
      console.log(`  ${printable(repo)}`);
      for (const change of group) console.log(`    ${formatChange(change)}`);
      console.log('');
    }
  }

  if (blocked.length > 0) {
    console.log(`${blocked.length} not applied:\n`);
    for (const [repo, group] of groupByRepo(blocked)) {
      console.log(`  ${printable(repo)}`);
      for (const change of group) console.log(`    ${formatChange(change)}`);
      console.log('');
    }
  }

  reportUnexamined(errors);
  reportSkipped(skipped);
  console.log('Nothing was changed. This command only reports.');
}

/** Name the repositories planning could not examine, when there are any. */
export function reportUnexamined(errors: PlanResult['errors']): void {
  if (errors.length === 0) return;
  console.log(`${errors.length} repositories could not be examined:\n`);
  for (const error of [...errors].sort((a, b) => a.repo.localeCompare(b.repo))) {
    console.log(`  ${printable(error.repo)}: ${printable(error.message)}`);
  }
  console.log('');
}

/** Say how many repositories were skipped for being archived, and which. */
export function reportSkipped(skipped: readonly SkippedRepository[]): void {
  if (skipped.length === 0) return;
  const noun = skipped.length === 1 ? 'repository' : 'repositories';
  const names = skipped.map((entry) => printable(entry.repo)).join(', ');
  console.log(`${skipped.length} archived ${noun} skipped: ${names}\n`);
}

/**
 * The repositories a set of changes touches. A change belonging to the owner
 * itself touches none, so it is left out rather than counted as a repository
 * with no name.
 */
function repositoriesIn(changes: Change[]): Set<string> {
  return new Set(
    changes.map((change) => change.repo).filter((name): name is string => name !== undefined),
  );
}

function countRepos(changes: Change[]): number {
  return repositoriesIn(changes).size;
}
