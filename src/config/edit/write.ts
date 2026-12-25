/** Writing an edited configuration file. */

import { lstatSync } from 'node:fs';
import { replaceFile } from '../replace-file.js';

/**
 * Why a path cannot be written as a configuration file, when it cannot: only a
 * regular file is replaced, and a symbolic link is not followed.
 */
export function writeProblem(path: string): string | undefined {
  const held = lstatSync(path, { throwIfNoEntry: false });
  if (!held) return 'it is not there';
  if (held.isSymbolicLink()) return 'it is a symbolic link';
  return held.isFile() ? undefined : 'it is not a regular file';
}

/**
 * Replace a configuration file, keeping its permissions.
 *
 * @throws Error when the file cannot be written, or is no longer a regular file.
 */
export function writeConfiguration(path: string, text: string): void {
  const problem = writeProblem(path);
  if (problem !== undefined) throw new Error(`${path} cannot be written: ${problem}`);
  replaceFile(path, text, lstatSync(path).mode & 0o777);
}
