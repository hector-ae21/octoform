/** Reading a secret from the environment of the run. */

import { SECRET_SOURCE } from '../config/shape.js';
import { register } from './redaction.js';
import { SecretValue } from './value.js';

/**
 * The secret a variable holds, remembered for redaction.
 *
 * A name without the `OCTOFORM_SECRET_` prefix is never read, whatever asked
 * for it.
 *
 * @returns Nothing when the variable is not set, is empty, or may not be read.
 */
export function readSecret(name: string): SecretValue | undefined {
  if (!SECRET_SOURCE.test(name)) return undefined;
  const text = process.env[name];
  if (!text) return undefined;
  register(text);
  return new SecretValue(text);
}

/** Remember every secret the environment holds, whether or not the run reads it. */
export function registerSecrets(): void {
  for (const name of Object.keys(process.env)) readSecret(name);
}
