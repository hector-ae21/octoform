/** The version of the running package. */

import { readFileSync } from 'node:fs';

let version: string | undefined;

/**
 * The version in the package's own `package.json`, read relative to this
 * compiled file rather than imported, so it resolves both for a local build
 * and for an installed package. The file is read on the first call only.
 */
export function packageVersion(): string {
  if (version === undefined) {
    const raw = readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
    version = (JSON.parse(raw) as { version: string }).version;
  }
  return version;
}
