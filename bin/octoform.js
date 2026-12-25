#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

/**
 * End a run that cannot reach the command line itself, keeping the one document
 * `--format json` promises on stdout.
 */
function refuse(message, exitCode, code) {
  console.error(message);
  const argv = process.argv.slice(2);
  if (
    argv.some(
      (arg, at) => arg === '--format=json' || (arg === '--format' && argv[at + 1] === 'json'),
    )
  ) {
    const option = argv.findIndex((arg) => arg.startsWith('-'));
    console.log(
      JSON.stringify(
        {
          schemaVersion: 2,
          octoformVersion: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version,
          command: argv.slice(0, Math.min(option < 0 ? argv.length : option, 2)).join(' '),
          exitCode,
          error: { code, message },
        },
        null,
        2,
      ),
    );
  }
  process.exitCode = exitCode;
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

function isStale() {
  try {
    const source = newestMtime(join(root, 'src'));
    const dist = join(root, 'dist');
    const built = existsSync(dist) ? newestMtime(dist) : 0;
    return source > built;
  } catch {
    return false;
  }
}

if (Number(process.versions.node.split('.')[0]) < MINIMUM_NODE_MAJOR) {
  refuse(
    `octoform requires Node.js ${MINIMUM_NODE_MAJOR} or newer. This is Node.js ${process.versions.node}.`,
    EXIT_USAGE_ERROR,
    'run.unsupported-node',
  );
} else if (isStale()) {
  refuse(
    'src/ is newer than dist/, and this command runs dist/.\n' +
      'Run `npm run build` first — otherwise you are testing the previous build,\n' +
      'which fails by quietly doing less than you asked for rather than by erroring.',
    EXIT_USAGE_ERROR,
    'run.stale-build',
  );
} else {
  import('../dist/cli.js')
    .then(({ main }) => main(process.argv.slice(2)))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      refuse(
        `${error instanceof Error ? error.message : String(error)}\nThis is an unexpected error.`,
        EXIT_FAILED,
        'run.unexpected',
      );
    });
}
