/** How much a set of changes is confirmed, according to the risk each one carries. */

import { abortMessage, confirm, confirmByTyping } from '../cli-prompt.js';
import { formatChange, printable } from '../report/format.js';
import type { Change, ConfirmationOptions, OwnerChanges, Risk } from '../types/index.js';

type ConfirmedRisk = Exclude<Risk, 'cost'>;

/** The risk a change is confirmed as. A `cost` change is treated as destructive. */
function confirmedRisk(change: Change): ConfirmedRisk {
  return change.risk === 'cost' ? 'destructive' : change.risk;
}

function destructiveOf(changes: readonly Change[]): Change[] {
  return changes.filter((change) => confirmedRisk(change) === 'destructive');
}

/** `owner/repo`, or the owner alone for a change to the organisation itself. */
export function placeOf(change: Change): string {
  return change.repo === undefined ? change.owner : `${change.owner}/${change.repo}`;
}

/** One line of a listing, marked when the change is not a normal one. */
export function formatListed(change: Change): string {
  const risk = confirmedRisk(change);
  return `${risk === 'normal' ? '' : `[${risk}] `}${formatChange(change)}`;
}

/** How many of the listed changes there are of each risk. */
export function riskSummary(changes: readonly Change[]): string {
  const count = (risk: ConfirmedRisk): number =>
    changes.filter((change) => confirmedRisk(change) === risk).length;
  return `Risk: ${count('normal')} normal, ${count('sensitive')} sensitive, ${count('destructive')} destructive.`;
}

/**
 * List the destructive changes together when other risks are listed with them.
 * Meant to be the last thing printed before the question.
 */
export function recapDestructive(changes: readonly Change[]): void {
  const destructive = destructiveOf(changes);
  if (destructive.length === 0 || destructive.length === changes.length) return;
  console.log('Destructive changes:');
  for (const change of destructive) console.log(`  ${listedWithPlace(change)}`);
}

function listedWithPlace(change: Change): string {
  return `${printable(placeOf(change))}  ${formatListed(change)}`;
}

/**
 * Whether the changes may not be applied at all: `yes` alone does not authorize
 * destructive changes. Says why, naming them, when that is the case.
 *
 * @param changes - Everything that would be applied or refused together.
 * @param refused - What is reported as not done.
 */
export function refuseUnauthorized(
  changes: readonly Change[],
  options: ConfirmationOptions,
  refused: string,
): boolean {
  const destructive = destructiveOf(changes);
  if (!options.yes || options.allowDestructive || destructive.length === 0) return false;
  console.error(
    `Refused: ${refused}. --yes does not authorize destructive changes:\n` +
      destructive.map((change) => `  ${listedWithPlace(change)}\n`).join('') +
      'Add --allow-destructive to apply them with the rest.',
  );
  return true;
}

/**
 * Ask before applying, once for the whole run, unless `yes` is set.
 *
 * Without destructive changes, or with `allowDestructive`, the question is
 * y/N. Otherwise the login of every owner holding destructive changes has to
 * be typed. Says so when the answer is not an agreement.
 *
 * @param owners - The changes about to be applied, by owner.
 * @returns Whether to go ahead.
 */
export async function confirmChanges(
  owners: readonly OwnerChanges[],
  options: ConfirmationOptions,
): Promise<boolean> {
  if (options.yes) return true;
  const total = owners.reduce((sum, owned) => sum + owned.changes.length, 0);
  const typed = options.allowDestructive
    ? []
    : owners.filter((owned) => destructiveOf(owned.changes).length > 0);

  if (typed.length === 0) {
    const answer = await confirm(`Apply ${total} change(s)?`);
    if (answer !== 'yes') console.log(abortMessage(answer));
    return answer === 'yes';
  }

  for (const { owner, changes } of typed) {
    const login = printable(owner);
    const answer = await confirmByTyping(
      `Apply ${total} change(s), ${destructiveOf(changes).length} destructive on ${login}? ` +
        `Type ${login} to confirm:`,
      owner,
    );
    if (answer === 'yes') continue;
    console.log(
      abortMessage(answer, 'Aborted. Nothing was changed.', '--yes and --allow-destructive'),
    );
    return false;
  }
  return true;
}
