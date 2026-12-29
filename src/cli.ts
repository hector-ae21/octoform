import { complain, say } from './report/io.js';
import { ConfigError } from './config/resolve.js';
import { asShown, asWritten, external } from './report/format.js';
import { EXIT_FAILED, EXIT_SUCCESS, EXIT_USAGE_ERROR } from './cli-exit-codes.js';
import { renderUsage } from './cli-contract.js';
import {
  asksForJson,
  classicScopesOf,
  ignoredFlags,
  parseArgs,
  typedCommand,
} from './cli/arguments.js';
import { registerSecrets } from './secrets/environment.js';
import { register } from './secrets/redaction.js';
import { onlineCommand } from './cli/command.js';
import { inspectConfiguration, migrate, validate } from './cli/offline.js';
import { runInit } from './cli/init.js';
import { runOnline } from './cli/online.js';
import { Run } from './cli/run.js';
import { applyPlan } from './commands/apply-plan.js';
import { errorCode, errorExitStatus, printedMessage } from './exit-status.js';
import { packageVersion } from './shared/version.js';
import type { CliArguments, ErrorCode } from './types/index.js';

export { parseArgs } from './cli/arguments.js';

const USAGE = renderUsage();

/**
 * Run one command line.
 *
 * With `--format json`, exactly one document is written to stdout however the
 * run ends, and everything meant for people goes to stderr.
 *
 * @returns The exit code.
 */
export async function main(argv: string[]): Promise<number> {
  tolerateClosedPipes();
  const typed = typedCommand(argv);
  const namespace = typed.split(' ')[0];
  if (namespace === 'ops' || namespace === 'edit') registerSecrets();
  if (namespace === 'edit')
    register((process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN)?.trim() ?? '');
  const run = new Run(asksForJson(argv), typed, packageVersion);
  let status: number;
  try {
    status = await dispatch(argv, run);
  } catch (error) {
    status = reportError(run, error);
  }
  return run.finish(status);
}

async function dispatch(argv: string[], run: Run): Promise<number> {
  let args: CliArguments;
  try {
    args = parseArgs(argv);
  } catch (error) {
    const message = error instanceof ConfigError ? error.marked : (error as Error).message;
    return refuseUsage(run, message, errorCode(error));
  }

  if (args.help || argv.length === 0) {
    run.textOnly();
    say(USAGE);
    return EXIT_SUCCESS;
  }
  if (args.version && !args.command) {
    run.textOnly();
    say(packageVersion());
    return EXIT_SUCCESS;
  }
  if (!args.command) {
    run.io.say(USAGE);
    run.fail('usage.unknown-command', 'No command was given.');
    return EXIT_USAGE_ERROR;
  }

  const ignored = ignoredFlags(args);
  if (ignored) {
    complain(ignored);
    run.fail('usage.unused-option', ignored);
    return EXIT_USAGE_ERROR;
  }

  const usage = (message: string, code: ErrorCode): number => refuseUsage(run, message, code);

  if (args.command === 'config') {
    if (args.subcommand === 'validate') return validate(run, args);
    if (args.subcommand === 'migrate') return migrate(run, args);
    return usage(
      args.subcommand
        ? `Unknown subcommand: config ${external(args.subcommand)}`
        : 'config needs a subcommand: config validate | config migrate',
      'usage.unknown-command',
    );
  }
  if (args.command === 'inspect' && args.subcommand === 'config') {
    return inspectConfiguration(run, args);
  }
  if (args.command === 'init') return await runInit(run, args);
  const command = onlineCommand(args);
  if ('refusal' in command) return usage(command.refusal, command.code);
  if (command.name === 'apply' && args.planFile) {
    const done = await applyPlan(args.planFile, {
      yes: args.yes,
      allowDestructive: args.allowDestructive,
      concurrency: args.concurrency,
      configPath: args.flags.includes('config') ? args.config : undefined,
      octoformVersion: packageVersion(),
      io: run.io,
      complain,
      canAsk: true,
      connect: () => run.client(),
      scopes: classicScopesOf('apply'),
      entered: (budget) => run.noteRateLimit(budget),
      loaded: (singleOwnerForm, warnings) => run.configurationLoaded(singleOwnerForm, warnings),
    });
    run.owners = done.owners;
    if (done.error) run.fail(done.error.code, done.error.message);
    return done.status;
  }
  return await runOnline(run, args, command, packageVersion);
}

function refuseUsage(run: Run, message: string, code: ErrorCode): number {
  complain(`${asShown(message)}\n`);
  complain(USAGE);
  run.fail(code, asWritten(message));
  return EXIT_USAGE_ERROR;
}

function reportError(run: Run, error: unknown): number {
  const exit = errorExitStatus(error);
  const message = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: number } | null)?.status;
  if (status) {
    complain(`GitHub API error ${status}: ${printedMessage(error)}`);
  } else {
    complain(printedMessage(error));
    if (exit === EXIT_FAILED) complain('This is an unexpected error.');
  }
  run.fail(errorCode(error), message);
  return exit;
}

/**
 * A reader that goes away must not turn into a crash, whose exit code would
 * mean something else.
 */
function tolerateClosedPipes(): void {
  for (const stream of [process.stdout, process.stderr]) {
    if (!stream.listeners('error').includes(ignoreClosedPipe)) {
      stream.on('error', ignoreClosedPipe);
    }
  }
}

function ignoreClosedPipe(error: NodeJS.ErrnoException): void {
  if (error.code !== 'EPIPE') throw error;
}
