/** The commands that never contact GitHub. */

import { complain } from '../report/io.js';
import { EXIT_FAILED, EXIT_SUCCESS, EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { migration, validation } from '../commands/config.js';
import { inspectConfig } from '../commands/inspect.js';
import { ConfigError, loadConfigWithSources } from '../config/resolve.js';
import { selectOwners } from '../config/selectors.js';
import { renderMigration, renderValidation } from '../report/config.js';
import { printedMessage } from '../exit-status.js';
import { reportInspectedConfig } from '../report/inspect.js';
import type { CliArguments } from '../types/index.js';
import type { Run } from './run.js';

/** `config validate`. */
export function validate(run: Run, args: CliArguments): number {
  const { config, singleOwnerForm, warnings } = loadConfigWithSources(args.config);
  const result = validation(config);
  run.result = result;
  if (!run.machine) renderValidation(args.config, result, run.io.say);
  run.configurationLoaded(singleOwnerForm, warnings);
  return EXIT_SUCCESS;
}

/** `config migrate`. */
export function migrate(run: Run, args: CliArguments): number {
  let done;
  try {
    done = migration(args.config, { write: args.write });
  } catch (error) {
    if (!(error instanceof ConfigError) || error.code !== 'config.not-written') throw error;
    complain(printedMessage(error));
    run.fail(error.code, error.message);
    return EXIT_FAILED;
  }
  run.result = {
    changed: true,
    written: done.written,
    files: done.files.map(({ shown, yaml }) =>
      done.written ? { path: shown } : { path: shown, text: yaml },
    ),
  };
  if (!run.machine) renderMigration(done, run.io.say);
  return EXIT_SUCCESS;
}

/**
 * `inspect config`: the fully resolved configuration for the selected owners,
 * offline, from the same load `config validate` makes.
 */
export function inspectConfiguration(run: Run, args: CliArguments): number {
  const { config, singleOwnerForm, warnings } = loadConfigWithSources(args.config);
  run.configurationLoaded(singleOwnerForm, warnings);
  const scopes = selectOwners(config, args.owners);
  if (scopes.length === 0) {
    const message = 'No owner matches the current selection. Nothing was done.';
    complain(message);
    run.fail('config.unknown-selection', message);
    return EXIT_USAGE_ERROR;
  }
  const entries = inspectConfig(scopes);
  run.owners = entries.map(({ owner, resolved }) => ({
    owner,
    exitCode: EXIT_SUCCESS,
    result: { resolved },
  }));
  if (!run.machine) reportInspectedConfig(entries);
  return EXIT_SUCCESS;
}
