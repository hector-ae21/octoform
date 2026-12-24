/** The text form of what planning found. */

import { formatChange, groupByRepo, printable } from './format.js';
import type { Change, Io, PlanResult, SkippedRepository } from '../types/index.js';

/** Print a plan: what would change, what would not and why. */
export function renderPlan(result: PlanResult, say: Io['say']): void {
  const { changes, blocked, errors, skipped = [] } = result;
  if (changes.length === 0 && blocked.length === 0 && errors.length === 0) {
    reportSkipped(skipped, say);
    say(`${result.scanned - skipped.length} repositories match the configuration. Nothing to do.`);
    return;
  }

  if (changes.length > 0) {
    say(`${changes.length} change(s) across ${countRepos(changes)} repositories:\n`);
    listByRepo(changes, say);
  }

  if (blocked.length > 0) {
    say(`${blocked.length} not applied:\n`);
    listByRepo(blocked, say);
  }

  reportUnexamined(errors, say);
  reportSkipped(skipped, say);
  say('Nothing was changed. This command only reports.');
}

/** Name the repositories planning could not examine, when there are any. */
export function reportUnexamined(errors: PlanResult['errors'], say: Io['say']): void {
  if (errors.length === 0) return;
  say(`${errors.length} repositories could not be examined:\n`);
  for (const error of [...errors].sort((a, b) => a.repo.localeCompare(b.repo))) {
    say(`  ${printable(error.repo)}: ${printable(error.message)}`);
  }
  say('');
}

/** Say how many repositories were skipped for being archived, and which. */
export function reportSkipped(skipped: readonly SkippedRepository[], say: Io['say']): void {
  if (skipped.length === 0) return;
  const noun = skipped.length === 1 ? 'repository' : 'repositories';
  const names = skipped.map((entry) => printable(entry.repo)).join(', ');
  say(`${skipped.length} archived ${noun} skipped: ${names}\n`);
}

function listByRepo(changes: Change[], say: Io['say']): void {
  for (const [repo, group] of groupByRepo(changes)) {
    say(`  ${printable(repo)}`);
    for (const change of group) say(`    ${formatChange(change)}`);
    say('');
  }
}

/** A change belonging to the owner itself touches no repository. */
function countRepos(changes: Change[]): number {
  return new Set(changes.flatMap((change) => change.repo ?? [])).size;
}
