/** The commands that never contact GitHub. */

import { printable } from '../report/format.js';
import { complain } from '../report/io.js';
import { entryNamed } from '../core/names.js';
import { EXIT_FAILED, EXIT_SUCCESS, EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { migration, validation } from '../commands/config.js';
import { inspectConfig, inspectRepositoryPolicy } from '../commands/inspect.js';
import { ConfigError, loadConfigTraced, loadConfigWithSources } from '../config/resolve.js';
import { narrowToQualifiedRepo, parseRepoSelector, selectOwners } from '../config/selectors.js';
import { renderMigration, renderValidation } from '../report/config.js';
import { printedMessage } from '../exit-status.js';
import { reportInspectedConfig } from '../report/inspect.js';
import type {
  CliArguments,
  InspectedOwner,
  MergeTrace,
  OwnerScope,
  ResolvedConfig,
} from '../types/index.js';
import type { Run } from './run.js';
import { refuseUnknownType, requireOneOwner } from './selection.js';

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
 * offline, from the same load `config validate` makes. With `--repo`, also what
 * applies to that repository.
 */
export function inspectConfiguration(run: Run, args: CliArguments): number {
  const traced = args.repo === undefined ? undefined : loadConfigTraced(args.config);
  const { config, singleOwnerForm, warnings } = traced ?? loadConfigWithSources(args.config);
  run.configurationLoaded(singleOwnerForm, warnings);
  const scopes = selectOwners(config, args.owners);
  if (scopes.length === 0) {
    const message = 'No owner matches the current selection. Nothing was done.';
    complain(message);
    run.fail('config.unknown-selection', message);
    return EXIT_USAGE_ERROR;
  }
  const entries = traced
    ? inspectRepository(run, config, scopes, args, traced.trace)
    : inspectConfig(scopes);
  run.owners = entries.map(({ owner, ...result }) => ({
    owner,
    exitCode: EXIT_SUCCESS,
    result,
  }));
  if (!run.machine) reportInspectedConfig(entries);
  return EXIT_SUCCESS;
}

/**
 * The one owner `--repo` is about, with what applies to the repository. Which
 * owner holds a bare name cannot be asked offline, so it has to be named.
 */
function inspectRepository(
  run: Run,
  config: ResolvedConfig,
  selected: OwnerScope[],
  args: CliArguments,
  trace: MergeTrace,
): InspectedOwner[] {
  refuseUnknownType(config, args);
  requireOneOwner(config, args);
  const selector = parseRepoSelector(args.repo ?? '');
  const scopes = selector.owner
    ? narrowToQualifiedRepo(
        config,
        selected,
        { owner: selector.owner, name: selector.name },
        args.owners.length > 0,
      )
    : selected;
  const asked = { name: selector.name, type: args.type };
  for (const scope of scopes) noteDeclaredType(run, scope, asked);
  return scopes.map((scope) => ({
    owner: scope.owner,
    resolved: scope,
    repository: inspectRepositoryPolicy(scope, asked, trace, args.config),
  }));
}

/** Say that `--type` is left aside for a repository the configuration gives a type. */
function noteDeclaredType(
  run: Run,
  scope: OwnerScope,
  asked: { name: string; type?: string },
): void {
  const [name, entry] = entryNamed(scope.repos, asked.name) ?? [];
  if (asked.type === undefined || name === undefined || !entry?.type) return;
  const message =
    `--type is not used: the configuration declares the type "${entry.type}" for ${name}, ` +
    'and a declared type wins over a custom property.';
  complain(`Note: ${printable(message)}`);
  run.warn({ code: 'usage.unused-option', message }, scope.owner);
}
