/** Questions answered through a pipe, asked by a process of their own. */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

const ASKING = `
  import { confirm } from ${JSON.stringify(new URL('../src/cli-prompt.js', import.meta.url).href)};
  const answers = [];
  for (let asked = 0; asked < Number(process.argv[1]); asked += 1) {
    answers.push(await confirm('Go?', process.stderr));
  }
  process.stdout.write(answers.join(','));
`;

/** Ask `questions` times with `input` on stdin, which is left open when `ends` is false. */
function ask(questions: number, input: string, ends = true): Promise<[number | null, string]> {
  const child = spawn(process.execPath, ['--input-type=module', '-e', ASKING, String(questions)], {
    timeout: 10_000,
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.resume();
  if (ends) child.stdin.end(input);
  else child.stdin.write(input);
  return new Promise((resolve) => child.on('close', (status) => resolve([status, stdout])));
}

test('every question reads its own line of a pipe', async () => {
  assert.deepEqual(await ask(3, 'y\nn\ny\n'), [0, 'yes,no,yes']);
});

test('input that ends leaves the other questions unanswered', async () => {
  assert.deepEqual(await ask(3, 'y\n'), [0, 'yes,unanswered,unanswered']);
});

test('a pipe left open does not keep the process running', async () => {
  assert.deepEqual(await ask(2, 'y\ny\n', false), [0, 'yes,yes']);
});
