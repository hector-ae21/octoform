/** What the command line says, read against the CLI contract. */

import { external } from '../report/format.js';
import { CLI_CONTRACT } from '../cli-contract.js';
import { ConfigError } from '../config/resolve.js';
import type { CliArguments, CliCommandContract } from '../types/index.js';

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
      args.owners.push(valueOf(arg, argv[++i]));
    } else if (arg === '--concurrency') {
      args.concurrency = positive(arg, valueOf(arg, argv[++i]), 'a positive integer');
    } else if (arg === '--expires-in') {
      args.expiresIn = positive(
        arg,
        valueOf(arg, argv[++i]),
        'a positive integer number of minutes',
      );
    } else if (arg === '--format') {
      const value = argv[++i];
      if (value !== 'text' && value !== 'json') {
        throw new ConfigError(
          `--format must be "text" or "json", got ${JSON.stringify(value)}`,
          value === undefined ? 'usage.missing-value' : 'usage.invalid-value',
        );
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
      const value = valueOf(arg, argv[++i]);
      if (arg === '--config') args.config = value;
      else if (arg === '--repo') args.repo = value;
      else if (arg === '--out') args.out = value;
      else if (arg === '--plan') args.planFile = value;
      else if (arg === '--user') args.user = value;
      else if (arg === '--role') args.role = value;
      else args.type = value;
    } else if (arg.startsWith('-')) {
      throw new ConfigError(`Unknown option: ${external(arg)}`, 'usage.unknown-option');
    } else if (!args.command) {
      args.command = arg;
    } else if (!args.subcommand) {
      args.subcommand = arg;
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

/** The classic token scopes the CLI contract declares a command needs. */
export function classicScopesOf(command: string): string[] {
  return [...(findCommand(command, undefined)?.classicScopes ?? [])];
}

/** The declared command the words name, if they name one. */
export function findCommand(
  command: string | undefined,
  subcommand: string | undefined,
): CliCommandContract | undefined {
  return CLI_CONTRACT.commands.find(
    ({ path }) => path[0] === command && (path[1] ?? subcommand) === subcommand,
  );
}

/**
 * Why some option given would be ignored by the command, as the CLI contract
 * declares it. Nothing for a command the contract does not know.
 */
export function ignoredFlags(args: CliArguments): string | undefined {
  const command = findCommand(args.command, args.subcommand);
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
  const takesValue = new Set(
    CLI_CONTRACT.options
      .filter((option) => option.syntax.includes('<'))
      .map((option) => `--${option.id}`),
  );
  const words = argv.filter(
    (arg, at) => !arg.startsWith('-') && !takesValue.has(argv[at - 1] ?? ''),
  );
  return findCommand(words[0], words[1])?.path.join(' ') ?? words.slice(0, 2).join(' ');
}
