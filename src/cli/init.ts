/** `init`, which asks GitHub without reading any configuration. */

import { GeneratedPlanError, initConfig, refuseExisting } from '../commands/init.js';
import { EXIT_BLOCKED, EXIT_FAILED, EXIT_SUCCESS } from '../cli-exit-codes.js';
import { ConfigError } from '../config/resolve.js';
import { parseRepoSelector } from '../config/selectors.js';
import { sameName } from '../core/names.js';
import { external, printable } from '../report/format.js';
import { renderInit } from '../report/init.js';
import { complain } from '../report/io.js';
import { isUserlessTokenRefusal } from '../transports/errors.js';
import { requireScopes } from '../transports/rest.js';
import { classicScopesOf } from './arguments.js';
import type { CliArguments, InitOptions } from '../types/index.js';
import type { Run } from './run.js';

/** What the command line asks `init` for, checked before anything is asked of GitHub. */
function requested(args: CliArguments): InitOptions {
  if (args.subcommand !== undefined) {
    throw new ConfigError(
      `Unexpected argument: ${external(args.subcommand)}`,
      'usage.unknown-command',
    );
  }
  const [owner, ...others] = args.owners;
  if (owner === undefined || others.length > 0) {
    throw new ConfigError(
      'init takes one account: name it with --owner <login>.',
      owner === undefined ? 'usage.missing-value' : 'usage.invalid-value',
    );
  }
  const repos = args.repos?.map((value) => {
    const selector = parseRepoSelector(value);
    if (selector.owner !== undefined && !sameName(selector.owner, owner)) {
      throw new ConfigError(
        `--repo "${external(value)}" and --owner disagree.`,
        'usage.invalid-value',
      );
    }
    return selector.name;
  });
  return {
    owner,
    path: args.out ?? 'octoform.yml',
    ...(repos === undefined ? {} : { repos }),
    ...(args.include === undefined ? {} : { include: args.include }),
  };
}

export async function runInit(run: Run, args: CliArguments): Promise<number> {
  const options = requested(args);
  refuseExisting(options.path);
  const octokit = run.client();
  try {
    run.noteRateLimit(await requireScopes(octokit, classicScopesOf('init')));
  } catch (error) {
    if (!isUserlessTokenRefusal(error)) throw error;
    const message = 'this token has no user behind it, so only what it covers is visible.';
    complain(`Note: ${message}`);
    run.warn({ code: 'auth.no-user', message });
  }
  try {
    const result = await initConfig(octokit, options);
    run.result = result;
    renderInit(result, run.io.say);
    for (const { repository, message } of result.unread) {
      run.warn({ code: 'github.error', message: `Could not read ${repository}: ${message}` });
    }
    return result.unread.length > 0 ? EXIT_BLOCKED : EXIT_SUCCESS;
  } catch (error) {
    if (!(error instanceof GeneratedPlanError)) throw error;
    complain(printable(error.message));
    run.fail(error.code, error.message);
    return EXIT_FAILED;
  }
}
