import { readFileSync, writeFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { ConfigError, loadConfigWithSources } from './config/resolve.js';
import { describeNotApplicable, notApplicable } from './config/applicability.js';
import { sameName } from './core/names.js';
import { isUserlessTokenRefusal } from './transports/errors.js';
import { narrowToQualifiedRepo, parseRepoSelector, selectOwners } from './config/selectors.js';
import { validateConfig, migrateConfig } from './commands/config.js';
import {
  inspectCapabilities,
  inspectConfig,
  inspectMembers,
  reportInspectedCapabilities,
  reportInspectedConfig,
  reportInspectedMembers,
} from './commands/inspect.js';
import { buildPlanArtifact } from './config/plan-artifact.js';
import { authenticatedLogin, detectOwnerKind, discoverOwner, listRepos } from './github/client.js';
import { createClient, rateLimitWarning, requireScopes } from './transports/rest.js';
import { auditOwner } from './commands/audit.js';
import { plan, summarizePlan } from './commands/plan.js';
import { apply } from './commands/apply.js';
import { applyPlan } from './commands/apply-plan.js';
import { classify } from './commands/classify.js';
import { propertiesSync } from './commands/properties.js';
import { convertMember, inviteMember, removeMember } from './commands/members.js';
import { printable } from './report/format.js';
import { CLI_CONTRACT, renderUsage } from './cli-contract.js';
import { noteSingleOwnerForm } from './cli-notes.js';
import { errorExitStatus, worstStatus } from './exit-status.js';
import { isExcluded } from './config/resolve.js';
import {
  EXIT_AUTH_ERROR,
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from './cli-exit-codes.js';
import type { OwnerScope, PlanResult, RepoSelector, ResolvedConfig } from './types/index.js';
import type { Octokit } from '@octokit/rest';

const USAGE = renderUsage();

/**
 * The running package's own version, read from `package.json` relative to
 * this compiled file rather than imported, so it resolves correctly whether
 * this is a local build or an installed npm package — both keep `package.json`
 * one directory above `dist/`.
 */
function packageVersion(): string {
  const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  return (JSON.parse(raw) as { version: string }).version;
}

interface Args {
  command?: string;
  subcommand?: string;
  config: string;
  help: boolean;
  owners: string[];
  repo?: string;
  type?: string;
  yes: boolean;
  allowDestructive: boolean;
  apply: boolean;
  strict: boolean;
  write: boolean;
  failFast: boolean;
  concurrency?: number;
  out?: string;
  planFile?: string;
  expiresIn?: number;
  user?: string;
  role?: string;
  format: 'text' | 'json';
  /** The options given, by their id in the CLI contract. */
  flags: string[];
}

export function parseArgs(argv: string[]): Args {
  const args: Args = {
    config: 'octoform.yml',
    help: false,
    owners: [],
    yes: false,
    allowDestructive: false,
    apply: false,
    strict: false,
    write: false,
    failFast: false,
    format: 'text',
    flags: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg.startsWith('-')) {
      args.flags.push(arg === '-y' ? 'yes' : arg === '-h' ? 'help' : arg.slice(2));
    }

    if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else if (arg === '--yes' || arg === '-y') {
      args.yes = true;
    } else if (arg === '--allow-destructive') {
      args.allowDestructive = true;
    } else if (arg === '--apply') {
      args.apply = true;
    } else if (arg === '--strict') {
      args.strict = true;
    } else if (arg === '--write') {
      args.write = true;
    } else if (arg === '--fail-fast') {
      args.failFast = true;
    } else if (arg === '--owner') {
      const value = argv[++i];
      if (!value) throw new ConfigError(`${arg} needs a value`);
      args.owners.push(value);
    } else if (arg === '--concurrency') {
      const value = argv[++i];
      if (!value) throw new ConfigError(`${arg} needs a value`);
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new ConfigError(`--concurrency must be a positive integer, got "${value}"`);
      }
      args.concurrency = parsed;
    } else if (arg === '--expires-in') {
      const value = argv[++i];
      if (!value) throw new ConfigError(`${arg} needs a value`);
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new ConfigError(
          `--expires-in must be a positive integer number of minutes, got "${value}"`,
        );
      }
      args.expiresIn = parsed;
    } else if (arg === '--format') {
      const value = argv[++i];
      if (value !== 'text' && value !== 'json') {
        throw new ConfigError(`--format must be "text" or "json", got ${JSON.stringify(value)}`);
      }
      args.format = value;
    } else if (
      arg === '--config' ||
      arg === '--repo' ||
      arg === '--type' ||
      arg === '--out' ||
      arg === '--plan' ||
      arg === '--user' ||
      arg === '--role'
    ) {
      const value = argv[++i];
      if (!value) throw new ConfigError(`${arg} needs a value`);
      if (arg === '--config') args.config = value;
      else if (arg === '--repo') args.repo = value;
      else if (arg === '--out') args.out = value;
      else if (arg === '--plan') args.planFile = value;
      else if (arg === '--user') args.user = value;
      else if (arg === '--role') args.role = value;
      else args.type = value;
    } else if (arg.startsWith('-')) {
      throw new ConfigError(`Unknown option: ${arg}`);
    } else if (!args.command) {
      args.command = arg;
    } else if (!args.subcommand) {
      args.subcommand = arg;
    } else {
      throw new ConfigError(`Unexpected argument: ${arg}`);
    }
  }

  return args;
}

export async function main(argv: string[]): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(`${(error as Error).message}\n`);
    console.error(USAGE);
    return EXIT_USAGE_ERROR;
  }

  if (args.help || !args.command) {
    console.log(USAGE);
    return args.help ? EXIT_SUCCESS : EXIT_USAGE_ERROR;
  }

  const ignored = ignoredFlags(args);
  if (ignored) {
    console.error(ignored);
    return EXIT_USAGE_ERROR;
  }

  try {
    if (args.command === 'config') return runConfigCommand(args);
    if (args.command === 'inspect' && args.subcommand === 'config') {
      return runInspectConfigCommand(args);
    }
    if (args.command === 'apply' && args.planFile) return await runApplyPlan(args, args.planFile);

    const { config, sourceDigests, singleOwnerForm } = loadConfigWithSources(args.config);
    noteSingleOwnerForm(singleOwnerForm);
    refuseUnknownType(config, args);
    const octokit = createClient();
    const selection = await resolveSelection(octokit, config, args);
    printScopeSummary(config, selection, args);
    if (args.command === 'plan' || args.command === 'apply')
      noteOrganizationLeftOut(selection, args);
    const each = async (run: (scope: OwnerScope) => Promise<CommandOutcome>): Promise<number> =>
      await forEachOwner(octokit, selection, args, run);
    /**
     * A command that only reads also runs with a token that has no user behind
     * it, whose scopes cannot be checked. A command that writes does not.
     */
    const enter = async (scopes: string[], access: 'read' | 'write'): Promise<void> => {
      try {
        const note = rateLimitWarning(await requireScopes(octokit, scopes));
        if (note) console.error(`Note: ${note}.`);
      } catch (error) {
        if (access === 'write' || !isUserlessTokenRefusal(error)) throw error;
        await noteOnlyPublicVisible(octokit, selection);
      }
    };

    switch (args.command) {
      case 'audit': {
        await enter(['repo'], 'read');
        await checkRepository(octokit, selection);
        return await each(async (scope) => {
          const { findings, unchecked } = await auditOwner(octokit, scope, selection.repoName);
          return {
            status: worstStatus(
              findings.length > 0 ? EXIT_CHANGES_PENDING : EXIT_SUCCESS,
              unchecked ? EXIT_BLOCKED : EXIT_SUCCESS,
            ),
          };
        });
      }
      case 'plan': {
        await enter(['repo'], 'read');
        await checkRepository(octokit, selection);
        const planResults = new Map<string, PlanResult>();
        const ownerIds = new Map<string, number>();
        const status = await each(async (scope) => {
          const result = await plan(
            octokit,
            scope,
            { repo: selection.repoName, type: args.type, concurrency: args.concurrency },
            { quiet: args.format === 'json' },
          );
          if (args.out) {
            ownerIds.set(scope.owner, (await discoverOwner(octokit, scope.owner)).id);
            planResults.set(scope.owner, result);
          }
          return {
            status: planExitStatus(result),
            summary: toRecord(summarizePlan(result)),
            data: { owner: scope.owner, ...result },
          };
        });
        if (args.out && selection.owners.length > 0) {
          const unplanned = selection.owners
            .map((scope) => scope.owner)
            .filter((owner) => !planResults.has(owner));
          if (unplanned.length > 0) {
            console.error(`No plan was saved: could not plan ${unplanned.join(', ')}.`);
            return status;
          }
          const unread = [...planResults].flatMap(([owner, result]) =>
            result.errors.map((error) => printable(`${owner}/${error.repo}`)),
          );
          if (unread.length > 0) {
            console.error(
              `The saved plan has no changes for what could not be read: ${unread.join(', ')}.`,
            );
          }
          const artifact = buildPlanArtifact(
            await authenticatedLogin(octokit),
            args.config,
            sourceDigests,
            selection.owners,
            planResults,
            ownerIds,
            packageVersion(),
            args.expiresIn,
          );
          writeFileSync(resolvePath(args.out), `${JSON.stringify(artifact, null, 2)}\n`, {
            encoding: 'utf8',
            mode: 0o600,
          });
          const saved = `Saved plan to ${args.out} (expires ${artifact.expiresAt}).`;
          if (args.format === 'json') console.error(saved);
          else console.log(`\n${saved}`);
        }
        return status;
      }
      case 'apply': {
        await enter(['repo'], 'write');
        await checkRepository(octokit, selection);
        return await each(async (scope) => {
          const result = await apply(octokit, scope, {
            repo: selection.repoName,
            type: args.type,
            yes: args.yes,
            allowDestructive: args.allowDestructive,
            concurrency: args.concurrency,
          });
          return { status: result.status, summary: toRecord(result.summary) };
        });
      }
      case 'classify': {
        await enter(args.apply ? ['repo', 'admin:org'] : ['repo'], args.apply ? 'write' : 'read');
        return await each(async (scope) => ({
          status: await classify(octokit, scope, { apply: args.apply, yes: args.yes }),
        }));
      }
      case 'properties': {
        if (args.subcommand !== 'sync') {
          console.error(
            args.subcommand
              ? `Unknown subcommand: properties ${args.subcommand}\n`
              : 'properties needs a subcommand: properties sync\n',
          );
          console.error(USAGE);
          return EXIT_USAGE_ERROR;
        }
        await enter(['repo', 'admin:org'], 'write');
        return await each(async (scope) => ({
          status: await propertiesSync(octokit, scope, { yes: args.yes }),
        }));
      }
      case 'members': {
        const action = args.subcommand;
        if (action !== 'invite' && action !== 'remove' && action !== 'convert') {
          console.error(
            action
              ? `Unknown subcommand: members ${action}\n`
              : 'members needs a subcommand: members invite | members remove | members convert\n',
          );
          console.error(USAGE);
          return EXIT_USAGE_ERROR;
        }
        const login = args.user;
        if (!login) {
          console.error('members needs --user <login>: these commands are about one person.\n');
          console.error(USAGE);
          return EXIT_USAGE_ERROR;
        }
        await enter(['admin:org'], 'write');
        /**
         * The account this run is authenticated as, read once so the guards
         * can refuse a command that would take away the ability to undo it.
         */
        const actor = await authenticatedLogin(octokit);
        return await each(async (scope) => {
          if ((await detectOwnerKind(octokit, scope.owner)) !== 'org') {
            console.error(
              `"${printable(scope.owner)}" is a personal account, which has no members.`,
            );
            return { status: EXIT_USAGE_ERROR };
          }
          const options = {
            yes: args.yes,
            ...(actor === undefined ? {} : { actor }),
            ...(args.role === undefined ? {} : { role: args.role }),
          };
          const status =
            action === 'invite'
              ? await inviteMember(octokit, scope, login, options)
              : action === 'remove'
                ? await removeMember(octokit, scope, login, options)
                : await convertMember(octokit, scope, login, options);
          return { status };
        });
      }
      case 'inspect': {
        if (args.subcommand === 'members') {
          await enter(['read:org'], 'read');
          return await each(async (scope) => {
            /**
             * A personal account has no members, no outside collaborators and
             * no invitations. Printing empty listings for it would look like
             * an answer rather than a category error.
             */
            if ((await detectOwnerKind(octokit, scope.owner)) !== 'org') {
              const error = `"${printable(scope.owner)}" is a personal account, which has no members to inspect.`;
              console.error(error);
              return { status: EXIT_USAGE_ERROR, error };
            }
            const report = await inspectMembers(octokit, scope);
            if (args.format !== 'json') reportInspectedMembers(report);
            return { status: EXIT_SUCCESS, data: report };
          });
        }
        if (args.subcommand !== 'capabilities') {
          console.error(
            args.subcommand
              ? `Unknown subcommand: inspect ${args.subcommand}\n`
              : 'inspect needs a subcommand: inspect config | inspect capabilities | inspect members\n',
          );
          console.error(USAGE);
          return EXIT_USAGE_ERROR;
        }
        await checkRepository(octokit, selection, { noteArchived: true });
        return await each(async (scope) => {
          const report = await inspectCapabilities(octokit, scope, selection.repoName);
          if (args.format !== 'json') reportInspectedCapabilities(scope.owner, report);
          return {
            status: EXIT_SUCCESS,
            data: selection.owners.length === 1 ? report : { owner: scope.owner, ...report },
          };
        });
      }
      default:
        console.error(`Unknown command: ${args.command}\n`);
        console.error(USAGE);
        return EXIT_USAGE_ERROR;
    }
  } catch (error) {
    const exit = errorExitStatus(error);
    const message = error instanceof Error ? error.message : String(error);
    const status = (error as { status?: number }).status;
    if (status) {
      console.error(`GitHub API error ${status}: ${message}`);
    } else {
      console.error(message);
      if (exit === EXIT_FAILED) console.error('This is an unexpected error.');
    }
    return exit;
  }
}

/**
 * Why some option given would be ignored by the command, as the CLI contract
 * declares it. Nothing for a command the contract does not know.
 */
function ignoredFlags(args: Args): string | undefined {
  const command = CLI_CONTRACT.commands.find(
    ({ path }) => path[0] === args.command && (path[1] ?? args.subcommand) === args.subcommand,
  );
  if (!command) return undefined;
  const name = command.path.join(' ');
  const outside = (used: readonly string[]): string =>
    [...new Set(args.flags.filter((flag) => !used.includes(flag)))]
      .map((flag) => `--${flag}`)
      .join(', ');

  const unused = outside(command.options);
  if (unused) return `${name} does not use ${unused}.`;
  for (const [option, used] of Object.entries(command.forms ?? {})) {
    if (!args.flags.includes(option)) continue;
    const beside = outside(used);
    if (beside) return `${name} --${option} does not use ${beside}.`;
  }
  for (const [option, needed] of Object.entries(command.requires ?? {})) {
    if (args.flags.includes(option) && !args.flags.includes(needed)) {
      return `${name} does not use --${option} without --${needed}.`;
    }
  }
  return undefined;
}

/**
 * A type nothing in the configuration declares or uses is a mistake, not an
 * empty selection.
 */
function refuseUnknownType(config: ResolvedConfig, args: Args): void {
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
    `--type "${args.type}" is not declared or used anywhere in this configuration` +
      (known.size > 0 ? ` (known: ${[...known].sort().join(', ')}).` : '.'),
  );
}

/**
 * `5` (failed) beats `4` (blocked, or a repository that could not be read)
 * beats `1` (changes pending): the worst thing that happened to this owner's
 * plan is what its exit class reports.
 */
function planExitStatus(result: PlanResult): number {
  if (result.errors.length > 0 || result.blocked.length > 0) return EXIT_BLOCKED;
  if (result.changes.length > 0) return EXIT_CHANGES_PENDING;
  return EXIT_SUCCESS;
}

/** `apply --plan`: the saved file already says which owners and changes it is about. */
async function runApplyPlan(args: Args, planFile: string): Promise<number> {
  return await applyPlan(planFile, {
    yes: args.yes,
    allowDestructive: args.allowDestructive,
    concurrency: args.concurrency,
    octoformVersion: packageVersion(),
  });
}

function runConfigCommand(args: Args): number {
  try {
    if (args.subcommand === 'validate') {
      const status = validateConfig(args.config);
      noteSingleOwnerForm(loadConfigWithSources(args.config).singleOwnerForm);
      return status;
    }
    if (args.subcommand === 'migrate') return migrateConfig(args.config, { write: args.write });

    console.error(
      args.subcommand
        ? `Unknown subcommand: config ${args.subcommand}\n`
        : 'config needs a subcommand: config validate | config migrate\n',
    );
    console.error(USAGE);
    return EXIT_USAGE_ERROR;
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      return EXIT_USAGE_ERROR;
    }
    throw error;
  }
}

/**
 * `inspect config`: the fully resolved configuration for the selected
 * owners, offline — the same guarantee `config validate` makes, since this is
 * the same load, just reported in full instead of as counts.
 */
function runInspectConfigCommand(args: Args): number {
  try {
    const { config, singleOwnerForm } = loadConfigWithSources(args.config);
    noteSingleOwnerForm(singleOwnerForm);
    const scopes = selectOwners(config, args.owners);
    if (scopes.length === 0) {
      console.error('No owner matches the current selection. Nothing was done.');
      return EXIT_USAGE_ERROR;
    }
    const entries = inspectConfig(scopes);
    if (args.format === 'json') {
      console.log(JSON.stringify(envelope('inspect config', entries), null, 2));
    } else {
      reportInspectedConfig(entries);
    }
    return EXIT_SUCCESS;
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      return EXIT_USAGE_ERROR;
    }
    throw error;
  }
}

/** The owners and, when narrowed, the single repository name a run should touch. */
interface Selection {
  owners: OwnerScope[];
  repoName?: string;
}

/** What one owner's run of a command reported, for isolation and the cross-owner summary. */
interface CommandOutcome {
  status: number;
  /** Present for plan and apply, whose results reduce to stable named counts. */
  summary?: Record<string, number>;
  /** What this owner contributes to the `--format json` document. */
  data?: object;
  /** Why there is no `data` to contribute. */
  error?: string;
}

function toRecord(value: object): Record<string, number> {
  return Object.fromEntries(Object.entries(value)) as Record<string, number>;
}

/**
 * Wrap `--format json` output in the versioned envelope every machine-
 * readable output shares, so a consumer can tell the shape of `data` from
 * `command` without guessing at the CLI invocation that produced it.
 */
function envelope<T>(command: string, data: T): { schemaVersion: 1; command: string; data: T } {
  return { schemaVersion: 1, command, data };
}

/**
 * Resolve `--owner`/`--repo` against the loaded configuration.
 *
 * A bare `--repo` name is checked for ambiguity across the selected owners
 * only when there is more than one of them — the common single-owner run
 * never pays for a listing it does not need.
 */
async function resolveSelection(
  octokit: Octokit,
  config: ResolvedConfig,
  args: Args,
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
    `--repo "${name}": no repository by that name in ${owners.map((scope) => scope.owner).join(', ')}.`,
  );
}

/**
 * Refuse a `--repo` the selected owner does not have, and say when it is one
 * the run will leave alone. An owner that cannot be listed is left for its own
 * run to report.
 */
async function checkRepository(
  octokit: Octokit,
  selection: Selection,
  options: { noteArchived?: boolean } = {},
): Promise<void> {
  const name = selection.repoName;
  const [scope] = selection.owners;
  if (name === undefined || !scope) return;

  let repos;
  try {
    repos = await listRepos(octokit, scope.owner, await detectOwnerKind(octokit, scope.owner));
  } catch {
    return;
  }
  const found = repos.find((repo) => sameName(repo.name, name));
  if (!found) throw unknownRepository(selection.owners, name);

  const where = `"${printable(found.name)}" of ${printable(scope.owner)}`;
  if (isExcluded(scope, found.name)) {
    console.error(`Note: ${where} is excluded by the configuration.`);
  } else if (options.noteArchived && found.archived) {
    console.error(`Note: ${where} is archived.`);
  }
}

/** Say once that a userless token sees only what is public of a personal account. */
async function noteOnlyPublicVisible(octokit: Octokit, selection: Selection): Promise<void> {
  for (const scope of selection.owners) {
    /** An owner that cannot be looked up is reported by its own run. */
    const kind = await detectOwnerKind(octokit, scope.owner).catch(() => undefined);
    if (kind !== 'user') continue;
    console.error(
      'Note: this token has no user behind it, so only public repositories are visible.',
    );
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
      `--repo "${name}" matches more than one selected owner: ${matches
        .map((scope) => `${scope.owner}/${name}`)
        .join(', ')}. Use one of those qualified forms instead.`,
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
function printScopeSummary(config: ResolvedConfig, selection: Selection, args: Args): void {
  const narrowed = args.owners.length > 0 || args.repo !== undefined || args.type !== undefined;
  if (config.owners.length <= 1 && !narrowed) return;

  const selected = selection.owners.map((scope) => scope.owner);
  const excluded = config.owners
    .map((scope) => scope.owner)
    .filter((owner) => !selected.includes(owner));

  const repo = selection.repoName ? `, repo "${selection.repoName}"` : '';
  const type = args.type ? `, type "${args.type}"` : '';
  const say = args.format === 'json' ? console.error : console.log;
  say(
    `Scope: ${selected.length} of ${config.owners.length} declared owner(s): ` +
      `${selected.join(', ') || '(none)'}${repo}${type}` +
      (excluded.length > 0 ? ` — excluded: ${excluded.join(', ')}` : ''),
  );
  say('');
}

/**
 * A run narrowed to some repositories says nothing about the organisation
 * above them, and says so when a selected owner declares one.
 */
function noteOrganizationLeftOut(selection: Selection, args: Args): void {
  if (selection.repoName === undefined && args.type === undefined) return;
  if (!selection.owners.some((scope) => scope.organization)) return;
  const note = 'Note: organization changes are left out of a run narrowed by --repo or --type.';
  if (args.format === 'json') console.error(note);
  else console.log(`${note}\n`);
}

/**
 * Run one command against every selected owner, in the order the
 * configuration named them.
 *
 * Owners are headed only when there is more than one, so a single-owner file
 * still produces the output it always has. An empty selection is reported as
 * such rather than silently doing nothing.
 *
 * A failure inside one owner never stops another: by default this continues
 * to the rest of the selection and reports every owner's outcome, isolated
 * from the others, at the end. `--fail-fast` stops after the first owner that
 * fails or is refused, and names the ones not run. Either way, the most severe
 * status among the owners actually run wins.
 *
 * With `--format json`, stdout gets one document once every owner is done,
 * holding what each contributed or why it did not, and everything else goes to
 * stderr.
 */
async function forEachOwner(
  octokit: Octokit,
  selection: Selection,
  args: Args,
  run: (scope: OwnerScope) => Promise<CommandOutcome>,
): Promise<number> {
  if (selection.owners.length === 0) {
    console.error('No owner matches the current selection. Nothing was done.');
    return EXIT_USAGE_ERROR;
  }

  const notes = await preflight(octokit, selection.owners, args.strict);
  const heading = selection.owners.length > 1;
  const json = args.format === 'json';
  const say = json ? console.error : console.log;
  let status = EXIT_SUCCESS;
  const totals: Record<string, number> = {};
  const entries: object[] = [];
  let ownerFailures = 0;

  for (const [index, scope] of selection.owners.entries()) {
    if (heading) {
      if (index > 0) say('');
      say(`=== ${scope.owner} ===\n`);
    }
    for (const note of notes.get(scope.owner) ?? []) say(`Note: ${note}`);
    if (notes.get(scope.owner)?.length) say('');

    let ownerStatus: number;
    try {
      const outcome = await run(scope);
      ownerStatus = outcome.status;
      entries.push(outcome.data ?? { owner: scope.owner, error: outcome.error });
      if (outcome.summary) mergeInto(totals, outcome.summary);
    } catch (error) {
      ownerFailures++;
      ownerStatus = errorExitStatus(error);
      const message = error instanceof Error ? error.message : String(error);
      entries.push({ owner: scope.owner, error: message });
      console.error(`  ${scope.owner}: FAILED — ${message}`);
    }
    status = worstStatus(status, ownerStatus);

    if (!args.failFast || (ownerStatus !== EXIT_FAILED && ownerStatus !== EXIT_AUTH_ERROR)) {
      continue;
    }
    const rest = selection.owners.slice(index + 1).map((left) => left.owner);
    if (rest.length > 0) console.error(`Not run because of --fail-fast: ${rest.join(', ')}.`);
    entries.push(...rest.map((owner) => ({ owner, error: 'not run because of --fail-fast' })));
    break;
  }

  if (heading) printTotals(totals, ownerFailures, say);
  if (json) {
    const command = [args.command, args.subcommand].filter(Boolean).join(' ');
    const data = heading ? entries : entries[0];
    console.log(JSON.stringify(envelope(command, data), null, 2));
  }
  return status;
}

function mergeInto(totals: Record<string, number>, summary: Record<string, number>): void {
  for (const [key, value] of Object.entries(summary)) {
    totals[key] = (totals[key] ?? 0) + value;
  }
}

/**
 * The buckets are exclusive so they sum to what was scanned, which means a
 * repository that both changed and was blocked is counted as changed. Left
 * there, the total would understate how much of the run cannot be applied, so
 * the wider count is reported alongside it rather than folded into it.
 */
function printTotals(
  totals: Record<string, number>,
  ownerFailures: number,
  say: (line: string) => void,
): void {
  const { blockedRepositories, ...buckets } = totals;
  const parts = Object.entries(buckets).map(([key, value]) => `${key}: ${value}`);
  if (ownerFailures > 0) parts.push(`owners unreachable: ${ownerFailures}`);
  if (parts.length === 0) return;
  say(`\nTotal — ${parts.join(', ')}`);
  const alsoChanged = (blockedRepositories ?? 0) - (buckets.blocked ?? 0);
  if (alsoChanged > 0) {
    say(
      `${blockedRepositories} repositories carry blocked work; ${alsoChanged} of them are ` +
        'counted above as changed because they also have changes to apply.',
    );
  }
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
 * An owner whose kind cannot even be discovered here is left out of `notes`
 * rather than aborting the whole preflight: the main loop calls the same
 * discovery again for that owner and reports the failure there, isolated from
 * the rest of the selection exactly like any other per-owner failure.
 */
async function preflight(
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
    );
  }
  return notes;
}
