import { relative, resolve as resolvePath } from 'node:path';
import type { Octokit } from '@octokit/rest';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { structuralDigest } from '../config/digest.js';
import { readPlanArtifact, toPlainChange, verifyPlanArtifact } from '../config/plan-artifact.js';
import { loadConfigWithSources } from '../config/resolve.js';
import { classicScopesOf } from '../cli/arguments.js';
import { authenticatedLogin, discoverOwner } from '../github/client.js';
import { packageVersion } from '../shared/version.js';
import { refusedToken, stoppedRequests } from '../transports/resilience.js';
import { checkToken } from '../transports/rest.js';
import { checkConcurrency } from '../core/concurrency.js';
import { sameName } from '../core/names.js';
import {
  asShown,
  asWritten,
  external,
  formatChange,
  groupByRepo,
  printable,
} from '../report/format.js';
import { reportOutcomes } from '../report/outcomes.js';
import {
  confirmChanges,
  declineUnasked,
  formatListed,
  placeOf,
  recapDestructive,
  refuseUnauthorized,
  riskSummary,
} from './confirmation.js';
import { summarizeApply } from './apply.js';
import { checkAvailability, reportUnavailable } from './availability.js';
import { executeChanges, outcomeStatus } from './execute.js';
import { plan } from './plan.js';
import type {
  AppliedChange,
  ApplyOutput,
  ApplySavedPlanOptions,
  ApplySavedPlanResult,
  Change,
  Io,
  OwnerEntry,
  PlanArtifact,
  PlanArtifactOwner,
  Problem,
  RateLimitStatus,
} from '../types/index.js';

/**
 * What {@link applyPlan} needs from whoever runs it, on top of what the
 * library's caller chooses.
 */
export interface ApplyPlanOptions extends ApplySavedPlanOptions {
  /** The running version, which has to be the one that saved the plan. */
  octoformVersion: string;
  io: Io;
  /** Where the reason of a refusal is printed. */
  complain: Io['say'];
  /** Whether the question can be asked through `io`. */
  canAsk: boolean;
  /** Build the client, once the file has been read. */
  connect: () => Octokit;
  /** The classic scopes the token needs, checked before GitHub is asked anything else. */
  scopes: string[];
  /** Told the request budget left once the token has passed the check. */
  entered: (budget: RateLimitStatus) => void;
  /** Told whether the configuration behind a valid plan has the single-owner form. */
  loaded: (singleOwnerForm: boolean, warnings: readonly Problem[]) => void;
}

/**
 * Apply exactly a plan saved by {@link savePlan} or `octoform plan --out`, with
 * every check of `octoform apply --plan`: the token's scopes, the
 * configuration, the actor, the owners' numeric ids, the octoform version, the
 * expiry, the authorization of destructive changes, and that GitHub still
 * matches what the plan recorded. Nothing is printed unless `io` is given.
 * The client's own notices, such as a rate-limit wait, go where it was created
 * to send them.
 *
 * A refusal is returned in `error`, or in the `error` of each owner.
 *
 * @param planFile - Path of the saved plan.
 * @throws ConfigError when the file cannot be read as a saved plan, or when
 *   `options.concurrency` is not a positive integer.
 * @throws AuthError when the token lacks a scope the command needs.
 *
 * @example
 * ```ts
 * const run = await applySavedPlan(createClient(), 'plan.json', { yes: true });
 * if (run.error) console.error(run.error.code, run.error.message);
 * ```
 */
export async function applySavedPlan(
  octokit: Octokit,
  planFile: string,
  options: ApplySavedPlanOptions,
): Promise<ApplySavedPlanResult> {
  checkConcurrency(options.concurrency);
  const io = options.io ?? { say: () => {}, asks: process.stdout };
  return await applyPlan(planFile, {
    ...options,
    io,
    complain: io.say,
    canAsk: options.io !== undefined,
    octoformVersion: packageVersion(),
    connect: () => octokit,
    scopes: classicScopesOf('apply'),
    entered: () => {},
    loaded: () => {},
  });
}

/**
 * Apply exactly a saved plan, to the owners and changes the file recorded.
 *
 * The token needs the classic scopes in `scopes`, checked before anything else
 * is asked of GitHub.
 *
 * Every check in {@link verifyPlanArtifact} must pass, and every change must
 * still be what planning GitHub again would produce, before anything is
 * written for any owner. With `yes` and without `allowDestructive`, a
 * destructive change for any owner refuses the whole file.
 *
 * @param planFile - Path of the file `plan --out` wrote.
 */
export async function applyPlan(
  planFile: string,
  options: ApplyPlanOptions,
): Promise<ApplySavedPlanResult> {
  const { io, complain } = options;
  const artifact = readPlanArtifact(planFile);
  const pinned = options.configPath;
  if (
    pinned !== undefined &&
    relative(resolvePath(pinned), resolvePath(artifact.configPath)) !== ''
  ) {
    const message =
      `Refusing to apply ${external(planFile)}: it was made with the configuration ` +
      `${external(resolvePath(artifact.configPath))}, not ${external(resolvePath(pinned))} ` +
      'given with --config.';
    complain(asShown(message));
    return refusedFile({ code: 'usage.invalid-value', message: asWritten(message) });
  }
  const octokit = options.connect();
  const token = await checkToken(octokit, options.scopes);
  options.entered(token.rateLimit);

  const ownerIds = new Map<string, number>();
  for (const owner of artifact.owners) {
    ownerIds.set(owner.login, (await discoverOwner(octokit, owner.login)).id);
  }
  const verification = verifyPlanArtifact(artifact, {
    actor: await authenticatedLogin(octokit),
    ownerIds,
    octoformVersion: options.octoformVersion,
  });
  if (!verification.valid) {
    const message = `Refusing to apply ${external(planFile)}: ${verification.detail} (${verification.reason}).`;
    complain(asShown(message));
    return refusedFile({ code: `plan.${verification.reason}`, message: asWritten(message) });
  }
  const { singleOwnerForm, warnings } = loadConfigWithSources(artifact.configPath);
  options.loaded(singleOwnerForm, warnings);

  const unavailable: Change[] = [];
  const attempted = artifact.owners.map((owner): PlanArtifactOwner => {
    const checked = checkAvailability(owner.changes);
    unavailable.push(...checked.unavailable);
    return {
      ...owner,
      changes: checked.ready,
      blocked: [...owner.blocked, ...checked.unavailable],
    };
  });
  reportUnavailable(unavailable, io.say);

  const changeCount = attempted.reduce((sum, owner) => sum + owner.changes.length, 0);
  const blockedCount = attempted.reduce((sum, owner) => sum + owner.blocked.length, 0);
  if (changeCount === 0) {
    io.say(
      unavailable.length === 0
        ? 'Nothing to apply. The saved plan has no unblocked changes.'
        : `Nothing to apply. ${blockedCount} change(s) are blocked.`,
    );
    return {
      status: blockedCount > 0 ? EXIT_BLOCKED : EXIT_SUCCESS,
      owners: attempted.map((owner) =>
        entry(artifact.configPath, owner, owner.blocked.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS),
      ),
    };
  }

  show(artifact.configPath, attempted, planFile, changeCount, io.say);
  const changes = attempted.flatMap((owner) => owner.changes);
  const refused = refuseUnauthorized(changes, options, 'nothing was applied', complain);
  if (refused !== undefined) {
    return {
      status: EXIT_BLOCKED,
      owners: attempted.map((owner) => ({
        ...entry(artifact.configPath, owner, EXIT_BLOCKED),
        error: { code: 'run.needs-permission', message: refused },
      })),
    };
  }
  const declined =
    options.yes || options.canAsk
      ? await confirmChanges(
          attempted.map((owner) => ({ owner: owner.login, changes: owner.changes })),
          options,
          io,
        )
      : declineUnasked(changes, options);
  if (declined !== undefined) {
    return {
      status: EXIT_CHANGES_PENDING,
      owners: attempted.map((owner) => {
        const held = entry(artifact.configPath, owner, EXIT_CHANGES_PENDING);
        return {
          ...held,
          result: { ...held.result, declined: true },
          error: { code: 'run.declined', message: declined },
        };
      }),
    };
  }

  const moved = await movedSince(octokit, artifact, options.concurrency);
  if (moved.length > 0) {
    const message =
      `Refusing to apply ${external(planFile)}: GitHub no longer matches what the plan recorded.\n` +
      moved.map((line) => `  ${line}`).join('\n') +
      "\nNothing was changed. Run 'octoform plan' again and review the new plan.";
    complain(asShown(message));
    return refusedFile({ code: 'plan.stale', message: asWritten(message) });
  }

  io.say('');
  const results: AppliedChange[] = [];
  const owners: Array<OwnerEntry<ApplyOutput>> = [];
  for (const owner of attempted) {
    const done = await executeChanges(octokit, owner.login, owner.changes, {
      concurrency: options.concurrency,
      failed: new Set(unavailable.map(({ id }) => id)),
    });
    results.push(...done);
    const status = outcomeStatus(done, owner.blocked.length);
    owners.push(entry(artifact.configPath, owner, status, done));
  }
  reportOutcomes(results, placeOf, io.say);
  const { applied, failed, blocked } = summarizeApply(results, blockedCount);
  io.say(`Total — applied: ${applied}, failed: ${failed}, blocked: ${blocked}`);
  const refusal = refusedToken(octokit);
  return {
    status: outcomeStatus(results, blockedCount),
    owners: refusal
      ? owners.map((owner) =>
          owner.exitCode === EXIT_FAILED
            ? { ...owner, error: { code: refusal.code, message: refusal.message } }
            : owner,
        )
      : owners,
  };
}

function refusedFile(error: Problem): ApplySavedPlanResult {
  return { status: EXIT_USAGE_ERROR, owners: [], error };
}

/** One owner of the file, with what was done for it. */
function entry(
  configPath: string,
  owner: PlanArtifactOwner,
  exitCode: number,
  outcomes: AppliedChange[] = [],
): OwnerEntry<ApplyOutput> & { result: ApplyOutput } {
  return {
    owner: owner.login,
    exitCode,
    result: {
      summary: summarizeApply(outcomes, owner.blocked.length),
      outcomes,
      blocked: owner.blocked,
      configPath,
      errors: [],
      skipped: [],
    },
  };
}

function show(
  configPath: string,
  owners: readonly PlanArtifactOwner[],
  planFile: string,
  changeCount: number,
  say: Io['say'],
): void {
  const changes = owners.flatMap((owner) => owner.changes);
  say(`${changeCount} change(s) to apply from ${printable(planFile)}:`);
  say(`Configuration: ${printable(configPath)}`);
  say(`${riskSummary(changes)}\n`);
  for (const owner of owners) {
    if (owner.changes.length === 0) continue;
    say(`=== ${printable(owner.login)} ===`);
    for (const [repoName, group] of groupByRepo(owner.changes)) {
      say(`  ${printable(repoName)}`);
      for (const change of group) say(`    ${formatListed(change)}`);
    }
    say('');
  }
  recapDestructive(changes, say);
}

/**
 * Plan every owner that has changes again, limited to what the saved plan
 * touches, and describe each saved change that would no longer be planned
 * exactly as recorded, or that waits for a change the file does not hold. A
 * prerequisite that planning blocks is not asked of the file, since `apply`
 * does not wait for it either.
 */
async function movedSince(
  octokit: Octokit,
  artifact: PlanArtifact,
  concurrency: number | undefined,
): Promise<string[]> {
  const { config } = loadConfigWithSources(artifact.configPath);
  const moved: string[] = [];

  for (const owner of artifact.owners) {
    const scope = config.owners.find((candidate) => sameName(candidate.owner, owner.login));
    if (owner.changes.length === 0) continue;
    if (!scope) {
      moved.push(`${external(owner.login)}: is no longer declared in the configuration`);
      continue;
    }

    const fresh = await plan(
      octokit,
      scope,
      {
        repos: [...new Set(owner.changes.flatMap((change) => change.repo ?? []))],
        organization: owner.changes.some(
          (change) =>
            change.repo === undefined ||
            change.prerequisites.some((id) => id.startsWith(`${change.owner}#`)),
        ),
        concurrency,
      },
      { quiet: true },
    );
    /** A reading cut short says nothing about whether the plan still holds. */
    const stopped = stoppedRequests(octokit);
    if (stopped) throw stopped;

    const unread = new Set<string>();
    for (const error of fresh.errors) {
      unread.add(error.repo);
      moved.push(
        `${external(`${owner.login}/${error.repo}`)}: the repository could not be read: ` +
          external(error.message),
      );
    }

    const current = new Map(fresh.changes.map((change) => [change.id, change]));
    const refused = new Map(fresh.blocked.map((change) => [change.id, change]));
    const held = new Set(owner.changes.map((change) => change.id));
    for (const planned of owner.changes) {
      if (planned.repo !== undefined && unread.has(planned.repo)) continue;
      const found = current.get(planned.id);
      const missing = found?.prerequisites.filter((id) => current.has(id) && !held.has(id)) ?? [];
      if (missing.length > 0) {
        moved.push(
          `${external(placeOf(planned))}  ${external(planned.key)}: waits for ` +
            `${missing.map(external).join(', ')}, which would be applied and is not in the file`,
        );
        continue;
      }
      if (found && changeDigest(toPlainChange(found)) === changeDigest(planned)) continue;
      moved.push(
        `${external(placeOf(planned))}  ${external(planned.key)}: ` +
          difference(planned, found, refused.get(planned.id)),
      );
    }
  }

  return moved;
}

/**
 * What identifies a change between a saved plan and a later one. Why something
 * could not be checked is left out, so a failure of another kind the second
 * time does not make a plan stale.
 */
function changeDigest(change: Change): string {
  return structuralDigest(
    change.warningCode?.startsWith('read.')
      ? { ...change, warning: 'not checked', warningCode: 'read.incomplete' }
      : change,
  );
}

function difference(planned: Change, found?: Change, refused?: Change): string {
  if (refused) return `can no longer be applied: ${external(refused.blocked ?? '')}`;
  if (!found) {
    return 'is no longer part of a plan: GitHub already matches it, or what it applies to is gone';
  }
  const before = formatChange(planned);
  const now = formatChange(found);
  if (before === now) return 'what would be sent has changed since the plan was saved';
  return `was planned as "${before}", and is now "${now}"`;
}
