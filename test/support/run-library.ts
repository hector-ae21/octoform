/**
 * Entry point that calls the library as a program would, printing nothing of
 * its own: what it returned or threw goes to `library.json`.
 */

import { writeFileSync } from 'node:fs';
import { applySavedPlan, createClient, savePlan } from '../../src/index.js';
import type { LibraryCall, LibraryOutcome } from './types.js';

const call = JSON.parse(process.argv[2] as string) as LibraryCall;
const outcome: LibraryOutcome = { said: [] };
const octokit = createClient();

try {
  if (call.name === 'savePlan') {
    outcome.saved = await savePlan(octokit, 'octoform.yml', 'plan.json', call.options);
  } else {
    const io = { say: (line: string) => outcome.said.push(line), asks: process.stderr };
    outcome.applied = await applySavedPlan(octokit, 'plan.json', {
      ...call.options,
      ...(call.listen ? { io } : {}),
    });
  }
} catch (error) {
  const { message, code } = error as Error & { code?: string };
  outcome.thrown = { message, ...(code === undefined ? {} : { code }) };
}
writeFileSync('library.json', JSON.stringify(outcome), 'utf8');
