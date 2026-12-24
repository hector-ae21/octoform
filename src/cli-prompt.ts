import { createInterface } from 'node:readline/promises';

/**
 * Ask a yes/no question on the terminal. Anything but "y" is a no, and so is
 * input that ends without an answer.
 */
export async function confirm(question: string): Promise<boolean> {
  if (process.stdin.readableEnded) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ended = new Promise<string>((resolve) => rl.once('close', () => resolve('')));
  try {
    const answer = await Promise.race([rl.question(`${question} [y/N] `), ended]);
    return answer.trim().toLowerCase() === 'y';
  } finally {
    rl.close();
  }
}
