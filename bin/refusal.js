/**
 * The published exit classes the command reaches on its own. They are written
 * out because the build that defines them is what may be missing.
 */
export const EXIT_USAGE_ERROR = 2;
const EXIT_FAILED = 5;

/**
 * End a run that cannot reach the command line itself, keeping the one document
 * `--format json` promises on stdout.
 *
 * @param message - What is written to stderr and in the document.
 * @param exitCode - The exit code of the run.
 * @param code - The diagnostic code of the document.
 * @param version - Reads the version of the package; only called for the document.
 */
export function refuse(message, exitCode, code, version) {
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
          octoformVersion: version(),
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
 * Refuse a run that failed with an error the command line did not handle.
 *
 * @param error - What was thrown.
 * @param version - Reads the version of the package.
 */
export function refuseUnexpected(error, version) {
  refuse(
    `${error instanceof Error ? error.message : String(error)}\nThis is an unexpected error.`,
    EXIT_FAILED,
    'run.unexpected',
    version,
  );
}
