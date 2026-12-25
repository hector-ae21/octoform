import { terminalSafe } from './report/format.js';
import { redact } from './secrets/redaction.js';
import { createInterface } from 'node:readline/promises';
import type { Interface } from 'node:readline/promises';
import type { Answer } from './types/index.js';

/**
 * Ask a yes/no question on the terminal. Anything but "y" is a no. Input that
 * ends without an answer is told apart from it.
 */
export async function confirm(
  question: string,
  asks: NodeJS.WritableStream = process.stdout,
): Promise<Answer> {
  return await ask(`${question} [y/N] `, asks, (typed) => typed.toLowerCase() === 'y');
}

/**
 * Ask for a word to be typed, compared without case. Anything else is a no,
 * and input that ends without an answer is told apart from it.
 */
export async function confirmByTyping(
  question: string,
  expected: string,
  asks: NodeJS.WritableStream = process.stdout,
): Promise<Answer> {
  return await ask(`${question} `, asks, (typed) => typed.toLowerCase() === expected.toLowerCase());
}

/**
 * The line that reports a declined or unanswered question.
 *
 * @param answer - What the question was answered with.
 * @param said - What did not happen.
 * @param flags - The flags that let an unattended run go ahead.
 */
export function abortMessage(
  answer: Answer,
  said = 'Aborted. Nothing was changed.',
  flags = '--yes',
): string {
  return answer === 'unanswered'
    ? `${said} No answer was read; an unattended run needs ${flags}.`
    : said;
}

async function ask(
  prompt: string,
  asks: NodeJS.WritableStream,
  accepts: (typed: string) => boolean,
): Promise<Answer> {
  const shown = terminalSafe(redact(prompt));
  const typed = process.stdin.isTTY ? await askTerminal(shown, asks) : await askPiped(shown, asks);
  if (typed === undefined) return 'unanswered';
  return accepts(typed.trim()) ? 'yes' : 'no';
}

async function askTerminal(
  prompt: string,
  asks: NodeJS.WritableStream,
): Promise<string | undefined> {
  if (process.stdin.readableEnded) return undefined;
  const rl = createInterface({ input: process.stdin, output: asks });
  const ended = new Promise<undefined>((resolve) => rl.once('close', () => resolve(undefined)));
  try {
    return await Promise.race([rl.question(prompt), ended]);
  } finally {
    rl.close();
  }
}

/**
 * The one reader of an input that is not a terminal. A reader takes more than
 * the line it was asked for, so every question has to read from the same one.
 * It is paused between questions, so that it does not keep the process running.
 */
let piped: PipedReader | undefined;

interface PipedReader {
  reader: Interface;
  lines: AsyncIterator<string>;
  /** A closed reader still hands out the lines it had read, and cannot be resumed. */
  closed: boolean;
}

function openPiped(): PipedReader {
  const reader = createInterface({ input: process.stdin, terminal: false });
  const opened = { reader, lines: reader[Symbol.asyncIterator](), closed: false };
  reader.once('close', () => (opened.closed = true));
  return opened;
}

async function askPiped(prompt: string, asks: NodeJS.WritableStream): Promise<string | undefined> {
  if (!piped && process.stdin.readableEnded) return undefined;
  piped ??= openPiped();
  asks.write(prompt);
  if (!piped.closed) piped.reader.resume();
  try {
    const line = await piped.lines.next();
    return line.done === true ? undefined : line.value;
  } finally {
    if (!piped.closed) piped.reader.pause();
  }
}
