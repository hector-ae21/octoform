/** What the command line says, read against the CLI contract. */

import { external } from '../report/format.js';
import {
  CLI_CONTRACT,
  INIT_FAMILIES,
  INTERACTION_DURATIONS,
  INTERACTION_GROUPS,
  OUTPUT_FORMATS,
  TEAM_PRIVACIES,
} from '../cli-contract.js';
import { ConfigError } from '../config/resolve.js';
import type { CliArguments, CliCommandContract } from '../types/index.js';

const SHORT: Readonly<Record<string, string>> = { '-y': 'yes', '-h': 'help', '-v': 'version' };

/** Whether a word that starts with `-` is the value `edit set` waits for. */
function takesNegative(args: CliArguments, arg: string): boolean {
  const waiting =
    args.command === 'edit' &&
    args.subcommand === 'set' &&
    args.key !== undefined &&
    args.value === undefined;
  return waiting && /^-[\s\d.]/.test(arg);
}

/** Whether `edit` is followed by a resource, whose next word says what to do with it. */
function isEditResource({ command, subcommand }: CliArguments): boolean {
  return (
    command === 'edit' &&
    CLI_CONTRACT.commands.some(
      ({ path }) => path.length === 3 && path[0] === command && path[1] === subcommand,
    )
  );
}

/** A value that may be empty, which has a meaning for the options that take it. */
function textOf(option: string, value: string | undefined): string {
  if (value === undefined) throw new ConfigError(`${option} needs a value`, 'usage.missing-value');
  return value;
}

/** The options that take a value, as the CLI contract declares them. */
function valueOptions(): Set<string> {
  return new Set(
    CLI_CONTRACT.options
      .filter((option) => option.syntax.includes('<'))
      .map((option) => `--${option.id}`),
  );
}

/**
 * Split `--option=value` at the first `=`. An unknown option is left as typed.
 *
 * @throws ConfigError when the value is empty, or the option takes none.
 */
function splitOption(typed: string): { arg: string; attached?: string } {
  const at = typed.indexOf('=');
  if (!typed.startsWith('--') || at < 0) return { arg: typed };
  const arg = typed.slice(0, at);
  if (valueOptions().has(arg)) return { arg, attached: valueOf(arg, typed.slice(at + 1)) };
  if (CLI_CONTRACT.options.some((option) => arg === `--${option.id}`)) {
    throw new ConfigError(`${arg} takes no value`, 'usage.invalid-value');
  }
  return { arg: typed };
}

/** @throws ConfigError when an argument cannot be understood. */
export function parseArgs(argv: string[]): CliArguments {
  const args: CliArguments = {
    config: 'octoform.yml',
    help: false,
    owners: [],
    yes: false,
    allowDestructive: false,
    apply: false,
    strict: false,
    write: false,
    failFast: false,
    failed: false,
    noYamlSync: false,
    version: false,
    format: 'text',
    flags: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const typed = argv[i];
    if (typed === undefined) continue;
    if (takesNegative(args, typed)) {
      args.value = typed;
      continue;
    }
    const { arg, attached } = splitOption(typed);
    const next = (): string | undefined => attached ?? argv[++i];
    if (arg.startsWith('-')) {
      args.flags.push(SHORT[arg] ?? arg.slice(2));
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
    } else if (arg === '--failed') {
      args.failed = true;
    } else if (arg === '--version' || arg === '-v') {
      args.version = true;
    } else if (arg === '--no-yaml-sync') {
      args.noYamlSync = true;
    } else if (arg === '--from') {
      args.from = valueOf(arg, next());
    } else if (arg === '--team') {
      args.team = valueOf(arg, next());
    } else if (arg === '--name') {
      args.name = valueOf(arg, next());
    } else if (arg === '--permission') {
      args.permission = valueOf(arg, next());
    } else if (arg === '--property') {
      args.property = valueOf(arg, next());
    } else if (arg === '--ruleset') {
      args.ruleset = valueOf(arg, next());
    } else if (arg === '--privacy') {
      args.privacy = choice(arg, valueOf(arg, next()), TEAM_PRIVACIES);
    } else if (arg === '--description') {
      args.description = textOf(arg, next());
    } else if (arg === '--parent') {
      args.parent = textOf(arg, next());
    } else if (arg === '--value') {
      (args.values ??= []).push(textOf(arg, next()));
    } else if (arg === '--run') {
      args.run = positive(arg, valueOf(arg, next()), 'a run id, a positive integer');
    } else if (arg === '--delivery') {
      args.delivery = integerText(arg, valueOf(arg, next()), 'a delivery id, a positive integer');
    } else if (arg === '--to') {
      args.to = choice(arg, valueOf(arg, next()), INTERACTION_GROUPS);
    } else if (arg === '--for') {
      args.duration = choice(arg, valueOf(arg, next()), INTERACTION_DURATIONS);
    } else if (arg === '--input') {
      (args.inputs ??= []).push(input(valueOf(arg, next()), args.inputs));
    } else if (arg === '--include') {
      (args.include ??= []).push(choice(arg, valueOf(arg, next()), INIT_FAMILIES));
    } else if (arg === '--owner') {
      args.owners.push(valueOf(arg, next()));
    } else if (arg === '--concurrency') {
      args.concurrency = positive(arg, valueOf(arg, next()), 'a positive integer');
    } else if (arg === '--expires-in') {
      args.expiresIn = positive(arg, valueOf(arg, next()), 'a positive integer number of minutes');
    } else if (arg === '--format') {
      const value = next();
      const format = OUTPUT_FORMATS.find((entry) => entry === value);
      if (format === undefined) {
        throw new ConfigError(
          `--format must be "text" or "json", got ${JSON.stringify(value)}`,
          value === undefined ? 'usage.missing-value' : 'usage.invalid-value',
        );
      }
      args.format = format;
    } else if (
      arg === '--config' ||
      arg === '--repo' ||
      arg === '--type' ||
      arg === '--out' ||
      arg === '--plan' ||
      arg === '--user' ||
      arg === '--role' ||
      arg === '--workflow' ||
      arg === '--ref' ||
      arg === '--runner' ||
      arg === '--url'
    ) {
      const value = valueOf(arg, next());
      if (arg === '--config') args.config = value;
      else if (arg === '--repo') {
        args.repo = value;
        (args.repos ??= []).push(value);
      } else if (arg === '--out') args.out = value;
      else if (arg === '--plan') args.planFile = value;
      else if (arg === '--user') args.user = value;
      else if (arg === '--role') args.role = value;
      else if (arg === '--workflow') args.workflow = value;
      else if (arg === '--ref') args.ref = value;
      else if (arg === '--runner') args.runner = value;
      else if (arg === '--url') args.url = value;
      else args.type = value;
    } else if (arg.startsWith('-')) {
      const option = arg.replace(/=.*/su, '');
      throw new ConfigError(`Unknown option: ${external(option)}`, 'usage.unknown-option');
    } else if (!args.command) {
      args.command = arg;
    } else if (!args.subcommand) {
      args.subcommand = arg;
    } else if ((args.command === 'ops' || isEditResource(args)) && !args.action) {
      args.action = arg;
    } else if (args.command === 'edit' && !isEditResource(args) && args.key === undefined) {
      args.key = arg;
    } else if (args.command === 'edit' && args.subcommand === 'set' && args.value === undefined) {
      args.value = arg;
    } else if (args.command === 'edit') {
      /** What is left over can be a value, which is not repeated. */
      throw new ConfigError('Unexpected argument after edit', 'usage.unknown-command');
    } else {
      throw new ConfigError(`Unexpected argument: ${external(arg)}`, 'usage.unknown-command');
    }
  }

  return args;
}

function valueOf(option: string, value: string | undefined): string {
  if (!value) throw new ConfigError(`${option} needs a value`, 'usage.missing-value');
  return value;
}

/** One `--input`. The messages leave out what was typed, which may be sensitive. */
function input(typed: string, held: ReadonlyArray<[string, string]> = []): [string, string] {
  const at = typed.indexOf('=');
  if (at < 1) throw new ConfigError('--input takes name=value', 'usage.invalid-value');
  const name = typed.slice(0, at);
  if (held.some(([other]) => other === name)) {
    throw new ConfigError('--input names the same input twice', 'usage.invalid-value');
  }
  return [name, typed.slice(at + 1)];
}

function positive(option: string, value: string, expected: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ConfigError(
      `${option} must be ${expected}, got "${external(value)}"`,
      'usage.invalid-value',
    );
  }
  return parsed;
}

function choice<Value extends string>(
  option: string,
  value: string,
  choices: readonly Value[],
): Value {
  const found = choices.find((entry) => entry === value);
  if (found !== undefined) return found;
  throw new ConfigError(
    `${option} must be one of ${choices.join(', ')}, got "${external(value)}"`,
    'usage.invalid-value',
  );
}

/** A positive integer kept as typed, however large. */
function integerText(option: string, value: string, expected: string): string {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new ConfigError(
      `${option} must be ${expected}, got "${external(value)}"`,
      'usage.invalid-value',
    );
  }
  return value;
}

/** The classic token scopes the CLI contract declares a command needs. */
export function classicScopesOf(command: string): string[] {
  return [...(findCommand(command)?.classicScopes ?? [])];
}

/** The declared command the words name, if they name one. */
export function findCommand(...words: Array<string | undefined>): CliCommandContract | undefined {
  return CLI_CONTRACT.commands.find(({ path }) => path.every((word, at) => word === words[at]));
}

/**
 * Why some option given would be ignored by the command, as the CLI contract
 * declares it. Nothing for a command the contract does not know.
 */
export function ignoredFlags(args: CliArguments): string | undefined {
  const command = findCommand(args.command, args.subcommand, args.action);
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

/** Whether JSON was asked for, even by arguments that cannot all be understood. */
export function asksForJson(argv: readonly string[]): boolean {
  return argv.some(
    (arg, at) => arg === '--format=json' || (arg === '--format' && argv[at + 1] === 'json'),
  );
}

/**
 * The command that was typed: the declared one the words name, otherwise the
 * words themselves. Values of options are not words.
 */
export function typedCommand(argv: readonly string[]): string {
  const takesValue = valueOptions();
  const words = argv.filter(
    (arg, at) => !arg.startsWith('-') && !takesValue.has(argv[at - 1] ?? ''),
  );
  const resource = CLI_CONTRACT.commands.some(
    ({ path }) => path.length === 3 && path[0] === words[0] && path[1] === words[1],
  );
  const typed = words.slice(0, words[0] === 'ops' || resource ? 3 : 2);
  return findCommand(...words)?.path.join(' ') ?? typed.join(' ');
}
