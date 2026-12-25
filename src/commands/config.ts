import { external } from '../report/format.js';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ConfigError, loadConfig, loadConfigWithSources } from '../config/resolve.js';
import {
  declaresRootRepositories,
  migrateToMultiOwner,
  moveRepositoriesUnderOwner,
} from '../config/migrate.js';
import { renderMigration, renderValidation } from '../report/config.js';
import { TEXT_IO } from '../report/io.js';
import type { Migration, MigrateOptions, ResolvedConfig, ValidateOutput } from '../types/index.js';

/**
 * Load and resolve a configuration, reporting what it declares. Never
 * contacts GitHub: everything it checks is local to the file and its
 * imports, which is what makes it safe to run in a pull request from an
 * untrusted fork.
 */
export function validateConfig(path: string): number {
  renderValidation(path, validation(loadConfig(path)), TEXT_IO.say);
  return 0;
}

/** What a resolved configuration declares, by owner. */
export function validation(config: ResolvedConfig): ValidateOutput {
  return {
    version: config.version,
    owners: config.owners.map((scope) => ({
      owner: scope.owner,
      types: Object.keys(scope.types ?? {}).length,
      repos: Object.keys(scope.repos ?? {}).length,
    })),
  };
}

/**
 * Convert a legacy single-owner file to the multi-owner shape.
 *
 * Prints the result rather than writing it, unless `--write` is given. This
 * mirrors `plan`/`apply`: the destructive step is the one that needs to be
 * asked for explicitly.
 */
export function migrateConfig(path: string, options: MigrateOptions = {}): number {
  renderMigration(migration(path, options), TEXT_IO.say);
  return 0;
}

/**
 * The files a migration changes, written when `options.write` is set.
 *
 * @throws ConfigError when there is nothing to migrate, a file cannot be read,
 *   or, when writing, one has uncommitted changes.
 */
export function migration(path: string, options: MigrateOptions = {}): Migration {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new ConfigError(`Cannot read configuration file: ${external(path)}`, 'config.not-found');
  }
  const migrated = migrateToMultiOwner(raw, path);
  const stranded = strandedImports(path).map((source) => ({
    path: source,
    // Shown the way the root file declares it, rather than as the absolute
    // path resolution produced, so the preview matches what is in `imports`.
    shown: relative(dirname(path), source).split(sep).join('/'),
    ...moveRepositoriesUnderOwner(readFileSync(source, 'utf8'), migrated.owner, source),
  }));
  const files = [{ path, shown: path, ...migrated }, ...stranded].map(
    ({ path: file, shown, yaml }) => ({ path: file, shown, yaml }),
  );
  if (!options.write) return { owner: migrated.owner, written: false, unchecked: false, files };

  /**
   * Every file is checked before any of them is written. A migration that
   * converted the root and then refused an import would leave exactly the
   * broken state this whole feature exists to avoid.
   */
  const states = files.map((file) => ({ ...file, dirty: uncommittedChanges(file.path) }));
  const blocked = states.filter((file) => file.dirty === true);
  if (blocked.length > 0) {
    throw new ConfigError(
      `${blocked.map((file) => external(file.shown)).join(', ')} ${blocked.length === 1 ? 'has' : 'have'} ` +
        `uncommitted changes. Commit or stash them first, so the migration can be reviewed as ` +
        `its own diff. Nothing was written.`,
      'run.refused',
    );
  }

  for (const file of states) writeFileSync(file.path, file.yaml, 'utf8');
  return {
    owner: migrated.owner,
    written: true,
    unchecked: states.some((file) => file.dirty === undefined),
    files,
  };
}

/**
 * Imported files whose root `repos` block the root conversion would strand.
 *
 * Such a block is legal beside a root `owner` and rejected beside `owners`, so
 * converting the root on its own turns a configuration that loads into one
 * that does not. `0.4.1` refused the whole migration for this reason; the
 * files are now converted alongside the root instead, which is why this
 * returns them rather than throwing.
 *
 * Sorted so two runs over the same configuration migrate in the same order and
 * print the same preview.
 */
function strandedImports(path: string): string[] {
  const { sourceDigests } = loadConfigWithSources(path);
  const root = resolve(path);
  return Object.keys(sourceDigests)
    .filter((source) => source !== root)
    .filter((source) => declaresRootRepositories(readFileSync(source, 'utf8')))
    .sort();
}

/**
 * The `git` to start. Windows looks for a bare name in the working directory
 * first, so there it is the first `git.exe` of the absolute folders of `PATH`,
 * or `undefined` when none holds one.
 */
function gitExecutable(): string | undefined {
  if (process.platform !== 'win32') return 'git';
  return (process.env.PATH ?? '')
    .split(delimiter)
    .filter((folder) => isAbsolute(folder))
    .map((folder) => join(folder, 'git.exe'))
    .find((candidate) => existsSync(candidate));
}

/**
 * Whether `path` has uncommitted changes, or `undefined` when it is not
 * inside a git working tree at all — in which case there is no dirty-tree
 * protection to offer, and none to refuse over either.
 */
function uncommittedChanges(path: string): boolean | undefined {
  const git = gitExecutable();
  if (git === undefined) return undefined;
  try {
    const status = execFileSync(git, ['status', '--porcelain', '--', path], {
      cwd: dirname(path),
      encoding: 'utf8',
      // Outside a working tree git says so on stderr, which is this function's
      // answer rather than something the operator needs to read.
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return status.trim().length > 0;
  } catch {
    return undefined;
  }
}
