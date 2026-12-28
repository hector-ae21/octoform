import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType, resolvePolicy } from '../config/resolve.js';
import { entryNamed, includesName, sameName } from '../core/names.js';
import { blockedBy } from '../resources/diagnostics.js';
import {
  authenticatedLogin,
  detectOwnerKind,
  detectRulesetCapability,
  listRepos,
  propertyOf,
  readListedPropertyValues,
  readRepoDetail,
  takeDiscoveredOrganization,
} from '../github/client.js';
import { withinLimit } from '../transports/resilience.js';
import { capability } from '../github/capabilities.js';
import { DEFAULT_CONCURRENCY, checkConcurrency, mapWithConcurrency } from '../core/concurrency.js';
import { planRepo, policyLeavesAlone } from '../core/plan.js';
import { planOrganization } from '../core/organization.js';
import { linkToOrganization, observeResources } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import { runningAccount } from '../resources/account.js';
import { renderPlan } from '../report/plan.js';
import { TEXT_IO } from '../report/io.js';
import type {
  AlreadyRead,
  Change,
  OrganizationPolicy,
  OrganizationState,
  OwnerScope,
  PlanResult,
  PlanSelector,
  PlanSummary,
  RepoState,
  RunningAccount,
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
 *
 * @throws ConfigError when `only.concurrency` is not a positive integer, before
 *   anything is asked of GitHub.
 */
export async function plan(
  octokit: Octokit,
  scope: OwnerScope,
  only?: PlanSelector,
  opts?: { quiet?: boolean },
): Promise<PlanResult> {
  return planOwner(octokit, scope, only, { ...opts, reuseReads: false });
}

/**
 * {@link plan}. With `reuseReads`, what the run was already answered is not
 * asked for again: the organization found while telling what the owner is, and
 * the property values of the organization's listing. Only for a run that
 * writes nothing.
 *
 * A repository whose reading met a spent request limit is reported as not read,
 * with nothing planned for it.
 *
 * @throws RateLimitError when the limit is spent before the repositories are
 *   reached.
 */
export async function planOwner(
  octokit: Octokit,
  scope: OwnerScope,
  only: PlanSelector | undefined,
  opts: { quiet?: boolean; reuseReads: boolean },
): Promise<PlanResult> {
  checkConcurrency(only?.concurrency);
  const kind = await detectOwnerKind(octokit, scope.owner);
  /**
   * Read once for the whole run: every repository asks the same question of
   * it, and the answer cannot change while the run is in progress.
   */
  const actor = await authenticatedLogin(octokit);
  const account = runningAccount(octokit, async () => actor);
  const all = await listRepos(octokit, scope.owner, kind);

  const property = scope.classify?.property;
  const listed =
    property && kind === 'org' ? await readListedPropertyValues(octokit, scope.owner) : undefined;
  const types =
    property && kind === 'org' ? listed && propertyOf(listed, property) : new Map<string, string>();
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
    if (!opts.quiet) TEXT_IO.say('No repositories match.');
    return { changes: [], blocked: [], errors: [], scanned: 0 };
  }

  /**
   * The organization itself is planned before its repositories, and only when
   * a policy asks about it: reading it otherwise would spend a request to
   * compare nothing.
   */
  const discovered = opts.reuseReads ? takeDiscoveredOrganization(octokit, scope.owner) : undefined;
  const organizationChanges = organization
    ? planOrganization(
        scope.owner,
        kind,
        kind === 'org'
          ? await withinLimit(() =>
              readOrganization(
                octokit,
                scope.owner,
                organization,
                account,
                discovered && { organization: discovered },
              ),
            )
          : undefined,
        organization,
        actor,
      )
    : [];

  const skipped: SkippedRepository[] = targets
    .filter(
      (repo) =>
        !unresolved(repo) && policyLeavesAlone(repo, resolvePolicy(scope, repo)) === 'archived',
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
      const propertyValues = opts.reuseReads ? listed?.get(repo.name) : undefined;
      const [rulesetCapability, detail] = await withinLimit(
        async () =>
          [
            repo.visibility !== 'private' || !policy.rulesets?.length
              ? capability(
                  'supported',
                  'rulesets are always available on public repositories',
                  'resource-state',
                )
              : await detectRulesetCapability(octokit, scope.owner, repo.name, repo.default_branch),
            await readRepoDetail(
              octokit,
              scope.owner,
              repo,
              policy,
              account,
              propertyValues && { propertyValues },
            ),
          ] as const,
      );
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
    const linked = linkToOrganization(RESOURCES, organizationChanges, result.changes);
    for (const change of withoutAbsentProperties(scope, linked)) {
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
  if (!opts.quiet) renderPlan(result, TEXT_IO.say);
  return result;
}

/**
 * Block a value set for a property the organization declares absent, which
 * GitHub refuses once the definition is gone.
 */
function withoutAbsentProperties(scope: OwnerScope, changes: Change[]): Change[] {
  const prefix = 'properties.';
  return changes.map((change) => {
    if (!change.key.startsWith(prefix) || change.to === null || change.blocked !== undefined) {
      return change;
    }
    const name = change.key.slice(prefix.length);
    const [declared, definition] = entryNamed(scope.organization?.properties, name) ?? [];
    return definition?.mode === 'absent'
      ? {
          ...change,
          ...blockedBy(
            'declaration.invalid',
            `"organization.properties.${declared}.mode" is "absent", so the property is deleted and takes no value`,
          ),
        }
      : change;
  });
}

/** Gather the organization, asking only about what the policy declares. */
async function readOrganization(
  octokit: Octokit,
  owner: string,
  policy: OrganizationPolicy,
  account: RunningAccount,
  known: AlreadyRead | undefined,
): Promise<OrganizationState> {
  const context = { octokit, owner, account, ...(known === undefined ? {} : { known }) };
  return (await observeResources(RESOURCES, 'organization', policy, context)) ?? {};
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
