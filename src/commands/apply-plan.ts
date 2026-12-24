import type { Octokit } from '@octokit/rest';
import { noteSingleOwnerForm } from '../cli-notes.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { structuralDigest } from '../config/digest.js';
import { readPlanArtifact, toPlainChange, verifyPlanArtifact } from '../config/plan-artifact.js';
import { loadConfigWithSources } from '../config/resolve.js';
import { authenticatedLogin, discoverOwner } from '../github/client.js';
import { createClient } from '../transports/rest.js';
import { sameName } from '../core/names.js';
import { formatChange, groupByRepo, printable } from '../report/format.js';
import {
  confirmChanges,
  formatListed,
  placeOf,
  recapDestructive,
  refuseUnauthorized,
  riskSummary,
} from './confirmation.js';
import { summarizeApply } from './apply.js';
import { executeChanges, outcomeStatus, reportOutcomes } from './execute.js';
import { plan } from './plan.js';
import type { AppliedChange, Change, PlanArtifact } from '../types/index.js';

/** How a saved plan is applied. */
export interface ApplyPlanOptions {
  /** Skip the confirmation prompt. Does not authorize destructive changes. */
  yes: boolean;
  /**
   * Authorize destructive changes. With `yes`, without it nothing in the file
   * is applied when any owner has one.
   */
  allowDestructive?: boolean;
  /** Repositories read or applied to at once. */
  concurrency?: number;
  /** The running version, which has to be the one that saved the plan. */
  octoformVersion: string;
}

/**
 * Apply exactly a saved plan, to the owners and changes the file recorded.
 *
 * Every check in {@link verifyPlanArtifact} must pass, and every change must
 * still be what planning GitHub again would produce, before anything is
 * written for any owner. With `yes` and without `allowDestructive`, a
 * destructive change for any owner refuses the whole file.
 *
 * @param planFile - Path of the file `plan --out` wrote.
 * @returns The exit status of the run.
 */
export async function applyPlan(planFile: string, options: ApplyPlanOptions): Promise<number> {
  const artifact = readPlanArtifact(planFile);
  const octokit = createClient();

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
    console.error(
      `Refusing to apply ${planFile}: ${verification.detail} (${verification.reason}).`,
    );
    return EXIT_USAGE_ERROR;
  }
  noteSingleOwnerForm(loadConfigWithSources(artifact.configPath).singleOwnerForm);

  const changeCount = artifact.owners.reduce((sum, owner) => sum + owner.changes.length, 0);
  const blockedCount = artifact.owners.reduce((sum, owner) => sum + owner.blocked.length, 0);
  if (changeCount === 0) {
    console.log('Nothing to apply. The saved plan has no unblocked changes.');
    return blockedCount > 0 ? EXIT_BLOCKED : EXIT_SUCCESS;
  }

  show(artifact, planFile, changeCount);
  const changes = artifact.owners.flatMap((owner) => owner.changes);
  if (refuseUnauthorized(changes, options, 'nothing was applied')) return EXIT_BLOCKED;
  const confirmed = await confirmChanges(
    artifact.owners.map((owner) => ({ owner: owner.login, changes: owner.changes })),
    options,
  );
  if (!confirmed) return EXIT_CHANGES_PENDING;

  const moved = await movedSince(octokit, artifact, options.concurrency);
  if (moved.length > 0) {
    console.error(
      `Refusing to apply ${planFile}: GitHub no longer matches what the plan recorded.\n` +
        moved.map((line) => `  ${line}`).join('\n') +
        "\nNothing was changed. Run 'octoform plan' again and review the new plan.",
    );
    return EXIT_USAGE_ERROR;
  }

  console.log('');
  const results: AppliedChange[] = [];
  for (const owner of artifact.owners) {
    results.push(
      ...(await executeChanges(octokit, owner.login, owner.changes, {
        concurrency: options.concurrency,
      })),
    );
  }
  reportOutcomes(results, placeOf);
  const { applied, failed, blocked } = summarizeApply(results, blockedCount);
  console.log(`Total — applied: ${applied}, failed: ${failed}, blocked: ${blocked}`);
  return outcomeStatus(results, blockedCount);
}

function show(artifact: PlanArtifact, planFile: string, changeCount: number): void {
  const changes = artifact.owners.flatMap((owner) => owner.changes);
  console.log(`${changeCount} change(s) to apply from ${planFile}:`);
  console.log(`${riskSummary(changes)}\n`);
  for (const owner of artifact.owners) {
    if (owner.changes.length === 0) continue;
    console.log(`=== ${printable(owner.login)} ===`);
    for (const [repoName, group] of groupByRepo(owner.changes)) {
      console.log(`  ${printable(repoName)}`);
      for (const change of group) console.log(`    ${formatListed(change)}`);
    }
    console.log('');
  }
  recapDestructive(changes);
}

/**
 * Plan every owner that has changes again, limited to what the saved plan
 * touches, and describe each saved change that would no longer be planned
 * exactly as recorded.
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
      moved.push(`${printable(owner.login)}: is no longer declared in the configuration`);
      continue;
    }

    const fresh = await plan(
      octokit,
      scope,
      {
        repos: [...new Set(owner.changes.flatMap((change) => change.repo ?? []))],
        organization: owner.changes.some((change) => change.repo === undefined),
        concurrency,
      },
      { quiet: true },
    );

    const unread = new Set<string>();
    for (const error of fresh.errors) {
      unread.add(error.repo);
      moved.push(
        `${printable(`${owner.login}/${error.repo}`)}: the repository could not be read: ` +
          printable(error.message),
      );
    }

    const current = new Map(fresh.changes.map((change) => [change.id, change]));
    const refused = new Map(fresh.blocked.map((change) => [change.id, change]));
    for (const planned of owner.changes) {
      if (planned.repo !== undefined && unread.has(planned.repo)) continue;
      const found = current.get(planned.id);
      if (found && structuralDigest(toPlainChange(found)) === structuralDigest(planned)) continue;
      moved.push(
        `${printable(placeOf(planned))}  ${planned.key}: ` +
          difference(planned, found, refused.get(planned.id)),
      );
    }
  }

  return moved;
}

function difference(planned: Change, found?: Change, refused?: Change): string {
  if (refused) return `can no longer be applied: ${printable(refused.blocked ?? '')}`;
  if (!found) {
    return 'is no longer part of a plan: GitHub already matches it, or what it applies to is gone';
  }
  const before = formatChange(planned);
  const now = formatChange(found);
  if (before === now) return 'what would be sent has changed since the plan was saved';
  return `was planned as "${before}", and is now "${now}"`;
}
