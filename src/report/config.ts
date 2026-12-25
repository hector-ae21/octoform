/** The text form of the `config` commands. */

import { complain } from './io.js';
import { printable } from './format.js';
import type { Io, Migration, ValidateOutput } from '../types/index.js';

/** Say that a configuration is valid, and what it declares. */
export function renderValidation(path: string, result: ValidateOutput, say: Io['say']): void {
  say(`${printable(path)} is valid (configuration contract version ${result.version}).`);
  say('');
  say(`${result.owners.length} owner(s):`);
  for (const { owner, types, repos } of result.owners) {
    say(`  ${printable(owner)}  (${types} type(s), ${repos} repo entry/entries declared)`);
  }
}

/** Print the migrated files, or say which were written. */
export function renderMigration(migration: Migration, say: Io['say']): void {
  const { files } = migration;
  const count = files.length === 1 ? '1 file' : `${files.length} files`;
  if (!migration.written) {
    for (const file of files) {
      say(`# ${printable(file.shown)}`);
      say(file.yaml);
    }
    complain(`\nPreview only. Re-run with --write to update ${count} in place.`);
    return;
  }

  say(`Migrated ${count} for owner "${printable(migration.owner)}":`);
  for (const file of files) say(`  ${printable(file.shown)}`);
  if (migration.unchecked) {
    say('(Not inside a git working tree — nothing checked before writing.)');
  }
}
