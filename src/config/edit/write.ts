/** Writing an edited configuration file. */

import { accessSync, constants, lstatSync } from 'node:fs';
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
 * Whether the user is denied writing to a file, following it when it is a link.
 * Replacing a file needs no permission on the file itself, so this is asked for
 * on its own. The superuser is denied nothing.
 */
export function isReadOnly(path: string): boolean {
  try {
    accessSync(path, constants.W_OK);
    return false;
  } catch {
    return true;
  }
}

/**
 * Replace a configuration file, keeping its permissions.
 *
 * @throws Error when the file cannot be written, or is no longer a regular file.
 */
export function writeConfiguration(path: string, text: string): void {
  const problem = writeProblem(path);
  if (problem !== undefined) throw new Error(`${path} cannot be written: ${problem}`);
  if (isReadOnly(path)) throw new Error(`${path} cannot be written: it is read-only`);
  replaceFile(path, text, lstatSync(path).mode & 0o777);
}
