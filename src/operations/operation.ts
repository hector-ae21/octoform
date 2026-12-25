/**
 * What every operation shares: it asks, sends its one write, and reports how it
 * ended.
 */

import { abortMessage, confirm, confirmByTyping } from '../cli-prompt.js';
import { EXIT_BLOCKED, EXIT_CHANGES_PENDING, EXIT_FAILED } from '../cli-exit-codes.js';
import { errorCode } from '../exit-status.js';
import { printable } from '../report/format.js';
import { complain } from '../report/io.js';
import { errorStatus } from '../transports/errors.js';
import type {
  DestructiveQuestion,
  ErrorCode,
  Io,
  OperationOptions,
  OperationOutput,
  OwnerRun,
  StoppedOperation,
} from '../types/index.js';

/** How one run ended, as the document reports it. */
export function ended<Result extends OperationOutput>(
  status: number,
  result: Result,
  error?: OwnerRun<Result>['error'],
): OwnerRun<Result> {
  return { status, result, ...(error === undefined ? {} : { error }) };
}

/**
 * Say why nothing is sent.
 *
 * @param message - Built with `quote` around every value that came from outside.
 */
export function stopped(
  outcome: 'refused' | 'failed',
  code: ErrorCode,
  message: (quote: (value: string) => string) => string,
): StoppedOperation {
  complain(message(printable));
  return { status: EXIT_BLOCKED, outcome, error: { code, message: message(String) } };
}

/**
 * What a read of the target answers, or `undefined` when there is none. Any
 * other failure is thrown.
 */
export async function readTarget<Target>(
  read: () => Promise<{ data: unknown }>,
): Promise<Target | undefined> {
  try {
    return (await read()).data as Target;
  } catch (error) {
    if (errorStatus(error) !== 404) throw error;
    return undefined;
  }
}

/** The line a question adds about an archived repository. */
export function archivedNote(archived: boolean | undefined, place: string): string {
  return archived ? `\n${printable(place)} is archived.` : '';
}

/**
 * Say what will happen, ask unless `yes` is set, and send the write once.
 *
 * @param plan - What will happen, ready to print.
 * @param check - How to find out whether a write that got no answer took effect.
 * @param destructive - For a write that is destructive: the question says what
 *   undoing it takes, and asks for the owner login unless it was authorized.
 * @param recheck - Run after the answer, to stop when what was shown no longer holds.
 */
export async function confirmAndSend(
  plan: string,
  check: string,
  write: () => Promise<{ data: unknown }>,
  options: OperationOptions,
  io: Io,
  destructive?: DestructiveQuestion,
  recheck?: () => Promise<StoppedOperation | undefined>,
): Promise<{ data: unknown } | StoppedOperation> {
  io.say(plan);
  if (!options.yes) {
    const typed = destructive !== undefined && !destructive.authorized;
    const lead = destructive === undefined ? '' : `${destructive.consequence} `;
    const answer = typed
      ? await confirmByTyping(
          `${lead}Type ${printable(destructive.owner)} to confirm:`,
          destructive.owner,
          io.asks,
        )
      : await confirm(`${lead}Do it?`, io.asks);
    if (answer !== 'yes') {
      const flags = typed ? '--yes and --allow-destructive' : '--yes';
      const message = abortMessage(answer, 'Aborted. Nothing was sent.', flags);
      io.say(message);
      return {
        status: EXIT_CHANGES_PENDING,
        outcome: 'declined',
        error: { code: 'run.declined', message },
      };
    }
  }

  const changed = await recheck?.();
  if (changed) return changed;

  try {
    return await write();
  } catch (error) {
    const status = errorStatus(error);
    const unanswered = status === undefined || status === 408 || status >= 500;
    const reason = (error as Error).message;
    const message = unanswered
      ? `${reason}. It may have taken effect and was not sent again; ${check}.`
      : reason;
    complain(`FAILED: ${printable(message)}`);
    return { status: EXIT_FAILED, outcome: 'failed', error: { code: errorCode(error), message } };
  }
}
