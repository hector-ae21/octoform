import { terminalSafe } from './report/format.js';
import { redact } from './secrets/redaction.js';
import { createInterface } from 'node:readline/promises';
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
  if (process.stdin.readableEnded) return 'unanswered';
  const rl = createInterface({ input: process.stdin, output: asks });
  const ended = new Promise<undefined>((resolve) => rl.once('close', () => resolve(undefined)));
  try {
    const typed = await Promise.race([rl.question(terminalSafe(redact(prompt))), ended]);
    if (typed === undefined) return 'unanswered';
    return accepts(typed.trim()) ? 'yes' : 'no';
  } finally {
    rl.close();
  }
}
