/** Replacing a file so that it is never read half written. */

import { randomBytes } from 'node:crypto';
import { chmodSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve as resolvePath } from 'node:path';

/**
 * Write the content to a new file beside the target and rename it over the
 * target. A reader sees the old file or the new one, never part of one.
 *
 * @param path - The file to create or replace.
 * @param content - Its whole new content.
 * @param mode - The permissions of the file, where the system supports them.
 */
export function replaceFile(path: string, content: string, mode: number): void {
  const target = resolvePath(path);
  const temporary = join(dirname(target), `.octoform-${randomBytes(8).toString('hex')}.tmp`);
  try {
    writeFileSync(temporary, content, { encoding: 'utf8', mode, flag: 'wx' });
    chmodSync(temporary, mode);
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
