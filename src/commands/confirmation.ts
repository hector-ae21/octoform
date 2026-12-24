/** How much a set of changes is confirmed, according to the risk each one carries. */

import { abortMessage, confirm, confirmByTyping } from '../cli-prompt.js';
import { formatChange, printable } from '../report/format.js';
import type { Change, ConfirmationOptions, Io, OwnerChanges, Risk } from '../types/index.js';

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
export function recapDestructive(changes: readonly Change[], say: Io['say']): void {
  const destructive = destructiveOf(changes);
  if (destructive.length === 0 || destructive.length === changes.length) return;
  say('Destructive changes:');
  for (const change of destructive) say(`  ${listedWithPlace(change)}`);
}

function listedWithPlace(change: Change): string {
  return `${printable(placeOf(change))}  ${formatListed(change)}`;
}

/**
 * Whether the changes may not be applied at all: `yes` alone does not authorize
 * destructive changes. Says why on stderr, naming them, when that is the case.
 *
 * @param changes - Everything that would be applied or refused together.
 * @param refused - What is reported as not done.
 * @returns The reason as it is, without terminal escaping, or nothing when the
 *   changes may go ahead.
 */
export function refuseUnauthorized(
  changes: readonly Change[],
  options: ConfirmationOptions,
  refused: string,
): string | undefined {
  const destructive = destructiveOf(changes);
  if (!options.yes || options.allowDestructive || destructive.length === 0) return undefined;
  const message = (lines: string[]): string =>
    `${refused}. --yes does not authorize destructive changes:\n` +
    lines.map((line) => `  ${line}\n`).join('') +
    'Add --allow-destructive to apply them with the rest.';
  console.error(`Refused: ${printableLines(message(destructive.map(listedWithPlace)))}`);
  return message(destructive.map((change) => `${placeOf(change)}  ${change.key}`));
}

/** {@link printable} applied to each line, keeping the line breaks. */
function printableLines(text: string): string {
  return text.split('\n').map(printable).join('\n');
}

/**
 * Ask before applying, once for the whole run, unless `yes` is set.
 *
 * Without destructive changes, or with `allowDestructive`, the question is
 * y/N. Otherwise the login of every owner holding destructive changes has to
 * be typed. Says so when the answer is not an agreement.
 *
 * @param owners - The changes about to be applied, by owner.
 * @returns What was said on declining, or nothing when the run goes ahead.
 */
export async function confirmChanges(
  owners: readonly OwnerChanges[],
  options: ConfirmationOptions,
  io: Io,
): Promise<string | undefined> {
  if (options.yes) return undefined;
  const total = owners.reduce((sum, owned) => sum + owned.changes.length, 0);
  const typed = options.allowDestructive
    ? []
    : owners.filter((owned) => destructiveOf(owned.changes).length > 0);
  const declined = (line: string): string => {
    io.say(line);
    return line;
  };

  if (typed.length === 0) {
    const answer = await confirm(`Apply ${total} change(s)?`, io.asks);
    return answer === 'yes' ? undefined : declined(abortMessage(answer));
  }

  for (const { owner, changes } of typed) {
    const login = printable(owner);
    const answer = await confirmByTyping(
      `Apply ${total} change(s), ${destructiveOf(changes).length} destructive on ${login}? ` +
        `Type ${login} to confirm:`,
      owner,
      io.asks,
    );
    if (answer === 'yes') continue;
    return declined(
      abortMessage(answer, 'Aborted. Nothing was changed.', '--yes and --allow-destructive'),
    );
  }
  return undefined;
}
