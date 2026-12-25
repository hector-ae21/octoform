/** Which owners and repository a run touches, and what has to hold before it starts. */

import { complain } from '../report/io.js';
import { describeNotApplicable, notApplicable } from '../config/applicability.js';
import { ConfigError, isExcluded } from '../config/resolve.js';
import { narrowToQualifiedRepo, parseRepoSelector, selectOwners } from '../config/selectors.js';
import { sameName } from '../core/names.js';
import { detectOwnerKind, listRepos } from '../github/client.js';
import { external, printable } from '../report/format.js';
import type {
  CliArguments,
  OwnerScope,
  RepoSelector,
  RepoState,
  ResolvedConfig,
  Selection,
} from '../types/index.js';
import type { Octokit } from '@octokit/rest';
import type { Run } from './run.js';

/**
 * A type nothing in the configuration declares or uses is a mistake, not an
 * empty selection.
 */
export function refuseUnknownType(config: ResolvedConfig, args: Pick<CliArguments, 'type'>): void {
  if (args.type === undefined) return;
  const known = new Set(
    config.owners.flatMap((scope) => [
      ...Object.keys(scope.types ?? {}),
      ...Object.values(scope.repos ?? {}).flatMap((entry) => entry?.type ?? []),
      ...(scope.classify?.rules ?? []).map((rule) => rule.type),
    ]),
  );
  if (known.has(args.type)) return;
  throw new ConfigError(
    `--type "${external(args.type)}" is not declared or used anywhere in this configuration` +
      (known.size > 0 ? ` (known: ${[...known].sort().map(external).join(', ')}).` : '.'),
    'config.unknown-selection',
  );
}

/**
 * Refuse an operation that does not name one account, either with `--owner`,
 * with `--repo owner/name` or by the configuration declaring only one.
 */
export function requireOneOwner(config: ResolvedConfig, args: CliArguments): void {
  if (args.repo !== undefined && parseRepoSelector(args.repo).owner !== undefined) return;
  if (selectOwners(config, args.owners).length === 1) return;
  throw new ConfigError(
    `${[args.command, args.subcommand, args.action].filter(Boolean).join(' ')} acts on one account: name it with --owner <login>.`,
    args.owners.length === 0 ? 'usage.missing-value' : 'usage.invalid-value',
  );
}

/**
 * Resolve `--owner`/`--repo` against the loaded configuration.
 *
 * A bare `--repo` name is checked for ambiguity across the selected owners
 * only when there is more than one of them — the common single-owner run
 * never pays for a listing it does not need.
 */
export async function resolveSelection(
  octokit: Octokit,
  config: ResolvedConfig,
  args: Pick<CliArguments, 'owners' | 'repo'>,
): Promise<Selection> {
  let owners = selectOwners(config, args.owners);
  let repoName: string | undefined;

  if (args.repo) {
    const selector = parseRepoSelector(args.repo);
    if (selector.owner) {
      owners = narrowToQualifiedRepo(
        config,
        owners,
        selector as RepoSelector & { owner: string },
        args.owners.length > 0,
      );
    } else if (owners.length > 1) {
      owners = await disambiguateRepo(octokit, owners, selector.name);
    }
    repoName = selector.name;
  }

  return { owners, repoName };
}

function unknownRepository(owners: OwnerScope[], name: string): ConfigError {
  return new ConfigError(
    `--repo "${external(name)}": no repository by that name in ${owners.map((scope) => external(scope.owner)).join(', ')}.`,
    'config.unknown-selection',
  );
}

/**
 * The repository `--repo` names, refusing one the selected owner does not
 * have. Nothing when no repository is named, or when the owner cannot be
 * listed, which is left for its own run to report.
 */
export async function findRepository(
  octokit: Octokit,
  selection: Selection,
): Promise<{ scope: OwnerScope; repo: RepoState } | undefined> {
  const name = selection.repoName;
  const [scope] = selection.owners;
  if (name === undefined || !scope) return undefined;

  let repos;
  try {
    repos = await listRepos(octokit, scope.owner, await detectOwnerKind(octokit, scope.owner));
  } catch {
    return undefined;
  }
  const repo = repos.find((candidate) => sameName(candidate.name, name));
  if (!repo) throw unknownRepository(selection.owners, name);
  return { scope, repo };
}

/** {@link findRepository}, saying when it is one the run will leave alone. */
export async function checkRepository(
  run: Run,
  octokit: Octokit,
  selection: Selection,
  options: { noteArchived?: boolean } = {},
): Promise<void> {
  const held = await findRepository(octokit, selection);
  if (!held) return;
  const { scope, repo: found } = held;

  const where = `"${printable(found.name)}" of ${printable(scope.owner)}`;
  const raw = `"${found.name}" of ${scope.owner}`;
  if (isExcluded(scope, found.name)) {
    complain(`Note: ${where} is excluded by the configuration.`);
    run.warn(
      { code: 'run.repository-excluded', message: `${raw} is excluded by the configuration.` },
      scope.owner,
    );
  } else if (options.noteArchived && found.archived) {
    complain(`Note: ${where} is archived.`);
    run.warn({ code: 'run.repository-archived', message: `${raw} is archived.` }, scope.owner);
  }
}

/** Say once that a userless token sees only what is public of a personal account. */
export async function noteOnlyPublicVisible(
  run: Run,
  octokit: Octokit,
  selection: Selection,
): Promise<void> {
  for (const scope of selection.owners) {
    /** An owner that cannot be looked up is reported by its own run. */
    const kind = await detectOwnerKind(octokit, scope.owner).catch(() => undefined);
    if (kind !== 'user') continue;
    const message = 'this token has no user behind it, so only public repositories are visible.';
    complain(`Note: ${message}`);
    run.warn({ code: 'auth.no-user', message });
    return;
  }
}

/**
 * Narrow to the owners that actually have a repository by this name.
 *
 * More than one match is an error, not a guess: applying a change to two
 * different repositories because they happen to share a name is exactly the
 * kind of scope expansion a selector exists to prevent.
 */
async function disambiguateRepo(
  octokit: Octokit,
  owners: OwnerScope[],
  name: string,
): Promise<OwnerScope[]> {
  const matches: OwnerScope[] = [];
  for (const scope of owners) {
    const kind = await detectOwnerKind(octokit, scope.owner);
    const repos = await listRepos(octokit, scope.owner, kind);
    if (repos.some((repo) => sameName(repo.name, name))) matches.push(scope);
  }

  if (matches.length === 0) throw unknownRepository(owners, name);
  if (matches.length > 1) {
    throw new ConfigError(
      `--repo "${external(name)}" matches more than one selected owner: ${matches
        .map((scope) => external(`${scope.owner}/${name}`))
        .join(', ')}. Use one of those qualified forms instead.`,
      'config.unknown-selection',
    );
  }
  return matches;
}

/**
 * Print which owners a run actually touches, when that is not obvious from
 * running the command with no selector at all.
 *
 * Silent for the common case — one declared owner, no selector — because a
 * line that never says anything but "everything, as declared" is noise, not
 * information.
 */
export function printScopeSummary(
  run: Run,
  config: ResolvedConfig,
  selection: Selection,
  args: CliArguments,
): void {
  const narrowed = args.owners.length > 0 || args.repo !== undefined || args.type !== undefined;
  if (config.owners.length <= 1 && !narrowed) return;

  const selected = selection.owners.map((scope) => scope.owner);
  const excluded = config.owners
    .map((scope) => scope.owner)
    .filter((owner) => !selected.includes(owner));

  const repo = selection.repoName ? `, repo "${printable(selection.repoName)}"` : '';
  const type = args.type ? `, type "${printable(args.type)}"` : '';
  const { say } = run.io;
  say(
    `Scope: ${selected.length} of ${config.owners.length} declared owner(s): ` +
      `${selected.join(', ') || '(none)'}${repo}${type}` +
      (excluded.length > 0 ? ` — excluded: ${excluded.join(', ')}` : ''),
  );
  say('');
}

/**
 * A run narrowed to some repositories says nothing about the organization
 * above them, and says so when a selected owner declares one.
 */
export function noteOrganizationLeftOut(run: Run, selection: Selection, args: CliArguments): void {
  if (selection.repoName === undefined && args.type === undefined) return;
  if (!selection.owners.some((scope) => scope.organization)) return;
  const message = 'organization changes are left out of a run narrowed by --repo or --type.';
  run.warn({ code: 'run.organization-left-out', message });
  run.io.say(run.machine ? `Note: ${message}` : `Note: ${message}\n`);
}

/**
 * Resolve every selected owner's kind and applicability before running
 * anything.
 *
 * Checked up front rather than owner by owner so that a configuration strict
 * validation would reject is rejected before the first account is touched. A
 * run that changed two accounts and then refused the third would be the worst
 * of both answers. Only the owners actually selected are checked: an
 * unselected owner's declarations are none of this run's business.
 *
 * An owner whose kind cannot even be discovered here is left out of the notes
 * rather than aborting the whole preflight: the main loop calls the same
 * discovery again for that owner and reports the failure there, isolated from
 * the rest of the selection exactly like any other per-owner failure.
 */
export async function preflight(
  octokit: Octokit,
  owners: OwnerScope[],
  strict: boolean,
): Promise<Map<string, string[]>> {
  const notes = new Map<string, string[]>();
  const rejected: string[] = [];

  for (const scope of owners) {
    let kind;
    try {
      kind = await detectOwnerKind(octokit, scope.owner);
    } catch {
      continue;
    }
    const lines = notApplicable(scope, kind).map((finding) => describeNotApplicable(finding, kind));
    if (lines.length === 0) continue;
    if (strict) rejected.push(...lines);
    notes.set(scope.owner, lines);
  }

  if (rejected.length > 0) {
    throw new ConfigError(
      'Strict validation rejected declarations that do not apply to their owner:\n' +
        rejected.map((line) => `  ${line}`).join('\n'),
      'config.not-applicable',
    );
  }
  return notes;
}
