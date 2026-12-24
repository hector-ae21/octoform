#!/usr/bin/env node
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The published exit classes this file can reach on its own. They are written
 * out because the build that defines them is what may be missing.
 */
const EXIT_USAGE_ERROR = 2;
const EXIT_FAILED = 5;

/** The major version `engines` declares. npm only warns when it is not met. */
const MINIMUM_NODE_MAJOR = 22;

if (Number(process.versions.node.split('.')[0]) < MINIMUM_NODE_MAJOR) {
  console.error(
    `octoform requires Node.js ${MINIMUM_NODE_MAJOR} or newer. This is Node.js ${process.versions.node}.`,
  );
  process.exit(EXIT_USAGE_ERROR);
}

/**
 * Refuse to run a build that is older than the source it was built from.
 *
 * This command runs `dist/`, not `src/`, so editing the source and running the
 * CLI happily executes the previous build — with no error, no warning, and
 * output that looks entirely legitimate. It cost a real debugging session:
 * `apply` applied the settings the old build knew about and silently skipped a
 * policy the new source had just added, which reads as "the tool ignored my
 * configuration" rather than "you did not rebuild".
 *
 * Only checked when `src/` is actually present. An installed copy from npm
 * ships `dist/` alone, where there is nothing to compare against and nothing
 * that could be stale.
 */
function newestMtime(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    const mtime = entry.isDirectory() ? newestMtime(path) : statSync(path).mtimeMs;
    if (mtime > newest) newest = mtime;
  }
  return newest;
}

try {
  const source = newestMtime(join(root, 'src'));
  const dist = join(root, 'dist');
  const built = existsSync(dist) ? newestMtime(dist) : 0;
  if (source > built) {
    console.error(
      'src/ is newer than dist/, and this command runs dist/.\n' +
        'Run `npm run build` first — otherwise you are testing the previous build,\n' +
        'which fails by quietly doing less than you asked for rather than by erroring.',
    );
    process.exit(EXIT_USAGE_ERROR);
  }
} catch {}

import('../dist/cli.js')
  .then(({ main }) => main(process.argv.slice(2)))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    console.error('This is an unexpected error.');
    process.exitCode = EXIT_FAILED;
  });
