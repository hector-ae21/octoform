/** The console report of `init`. */

import { splitOmissions } from '../config/generate.js';
import { printable } from './format.js';
import type { InitResult } from '../types/index.js';

/** The command that plans with the file at a path. */
export function planCommand(path: string): string {
  return path === 'octoform.yml' ? 'octoform plan' : `octoform plan --config ${path}`;
}

export function renderInit(result: InitResult, say: (line: string) => void): void {
  const count = result.repositories.length;
  say(
    `Wrote ${printable(result.path)}: ${count} ${count === 1 ? 'repository' : 'repositories'}` +
      `${result.organization ? ' and organization settings' : ''}.`,
  );
  if (result.archived.length > 0) {
    say(`Archived, left out: ${result.archived.map(printable).join(', ')}`);
  }
  for (const { repository, message } of result.unread) {
    say(`Could not read ${printable(repository)}, left out: ${printable(message)}`);
  }
  if (result.omitted.length > 0) say('Left out:');
  const { everywhere, rest } = splitOmissions(result.omitted, result.repositories);
  for (const { family, reason } of everywhere) {
    say(`  every repository: ${printable(family)}: ${printable(reason)}`);
  }
  for (const { repository, family, reason } of rest) {
    const where = repository === undefined ? '' : `${printable(repository)}: `;
    say(`  ${where}${printable(family)}: ${printable(reason)}`);
  }
  say(`Next: review the file, then run ${printable(planCommand(result.path))}.`);
}
