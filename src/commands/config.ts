import { external } from '../report/format.js';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ConfigError, loadConfig, loadConfigWithSources } from '../config/resolve.js';
import {
  declaresRootRepositories,
  migrateToMultiOwner,
  moveRepositoriesUnderOwner,
} from '../config/migrate.js';
import { isReadOnly, writeConfiguration, writeProblem } from '../config/edit/write.js';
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
 *   or, when writing, one has uncommitted changes, cannot be checked for them
 *   (`run.refused`) or cannot be written (`config.not-written`), in which case
 *   every file is left as it was.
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
  const states = files.map((file) => ({
    ...file,
    dirty: uncommittedChanges(resolve(file.path), file.shown),
  }));
  const blocked = states.filter((file) => file.dirty === true);
  if (blocked.length > 0) {
    throw new ConfigError(
      `${blocked.map((file) => external(file.shown)).join(', ')} ${blocked.length === 1 ? 'has' : 'have'} ` +
        `uncommitted changes. Commit or stash them first, so the migration can be reviewed as ` +
        `its own diff. Nothing was written.`,
      'run.refused',
    );
  }

  writeAll(states);
  return {
    owner: migrated.owner,
    written: true,
    unchecked: states.some((file) => file.dirty === undefined),
    files,
  };
}

/**
 * Write every file, or none: each one is checked first, and those already
 * written are put back when a later write fails. A symbolic link is kept and
 * its target replaced. A file reached through two paths is written once, and
 * refused when the two would give it different content.
 *
 * @throws ConfigError `config.not-written`, naming the file.
 */
function writeAll(files: ReadonlyArray<{ path: string; shown: string; yaml: string }>): void {
  const targets = new Map<string, { shown: string; yaml: string }>();
  for (const { path, shown, yaml } of files) {
    const target = realpathSync(path);
    const problem = writeProblem(target) ?? (isReadOnly(target) ? 'it is read-only' : undefined);
    if (problem !== undefined) throw notWritten(shown, problem, []);
    const other = targets.get(target);
    if (other && other.yaml !== yaml) {
      throw notWritten(shown, `it is the same file as ${other.shown}, converted differently`, []);
    }
    targets.set(target, { shown, yaml });
  }

  const written: Array<{ path: string; shown: string; original: string }> = [];
  for (const [path, { shown, yaml }] of targets) {
    try {
      const original = readFileSync(path, 'utf8');
      writeConfiguration(path, yaml);
      written.push({ path, shown, original });
    } catch (error) {
      const kept = written.filter((done) => !putBack(done.path, done.original));
      throw notWritten(
        shown,
        (error as Error).message,
        kept.map((done) => done.shown),
      );
    }
  }
}

/** Whether a written file could be given its previous content again. */
function putBack(path: string, original: string): boolean {
  try {
    writeConfiguration(path, original);
    return true;
  } catch {
    return false;
  }
}

function notWritten(shown: string, reason: string, converted: readonly string[]): ConfigError {
  const rest =
    converted.length === 0
      ? 'Nothing was migrated.'
      : `These stayed converted and have to be restored by hand: ${converted.map(external).join(', ')}.`;
  return new ConfigError(
    `${external(shown)} could not be written: ${external(reason)}. ${rest}`,
    'config.not-written',
  );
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

/** What git prints for a path that no working tree holds. */
const OUTSIDE_WORKING_TREE =
  /^fatal: (?:not a git repository \(or any|this operation must be run in a work tree)/mu;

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
 * Whether `path` has uncommitted changes, or `undefined` when git says it is
 * not inside a working tree, in which case there is nothing to refuse over.
 *
 * @throws ConfigError `run.refused` when git cannot be run or fails in any
 *   other way, so that a file is never overwritten unchecked.
 */
function uncommittedChanges(path: string, shown: string): boolean | undefined {
  const git = gitExecutable();
  if (git === undefined) throw unchecked(shown, 'git was not found');
  try {
    const status = execFileSync(git, ['status', '--porcelain', '--', path], {
      cwd: dirname(path),
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return status.trim().length > 0;
  } catch (error) {
    const { code, stderr, message } = error as Error & { code?: string; stderr?: string };
    if (code === 'ENOENT') throw unchecked(shown, 'git was not found');
    if (OUTSIDE_WORKING_TREE.test(stderr ?? '')) return undefined;
    throw unchecked(shown, stderr?.trim().split('\n')[0] || message);
  }
}

function unchecked(shown: string, reason: string): ConfigError {
  return new ConfigError(
    `${external(shown)} could not be checked for uncommitted changes: ${external(reason)}. ` +
      `Nothing was written. Fix git, or run config migrate without --write and save the ` +
      `printed result yourself.`,
    'run.refused',
  );
}
