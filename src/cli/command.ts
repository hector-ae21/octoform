/** Which command that asks GitHub the arguments name. */

import { external } from '../report/format.js';
import type { CliArguments, OnlineCommand, UsageRefusal } from '../types/index.js';

/**
 * The command to run, or why the arguments name none. It reads nothing but the
 * arguments, so a refusal comes before any configuration, token or request.
 */
export function onlineCommand(args: CliArguments): OnlineCommand | UsageRefusal {
  const { command, subcommand, user } = args;
  const refused = (
    refusal: string,
    code: UsageRefusal['code'] = 'usage.unknown-command',
  ): UsageRefusal => ({ refusal, code });
  const wrongSubcommand = (choices: string): UsageRefusal =>
    refused(
      subcommand
        ? `Unknown subcommand: ${command} ${external(subcommand)}`
        : `${command} needs a subcommand: ${choices}`,
    );

  switch (command) {
    case 'audit':
    case 'plan':
    case 'apply':
    case 'classify': {
      if (!subcommand) return { name: command };
      const unexpected = `Unexpected argument: ${external(subcommand)}`;
      return refused(
        command === 'classify'
          ? unexpected
          : `${unexpected}. To run ${command} on one repository, use --repo <name>.`,
      );
    }
    case 'properties':
      return subcommand === 'sync' ? { name: command } : wrongSubcommand('properties sync');
    case 'members':
      if (subcommand !== 'invite' && subcommand !== 'remove' && subcommand !== 'convert') {
        return wrongSubcommand('members invite | members remove | members convert');
      }
      return user
        ? { name: command, action: subcommand, login: user }
        : refused(
            'members needs --user <login>: these commands are about one person.',
            'usage.missing-value',
          );
    case 'inspect':
      return subcommand === 'members' || subcommand === 'capabilities'
        ? { name: command, listing: subcommand }
        : wrongSubcommand('inspect config | inspect capabilities | inspect members');
    default:
      return refused(`Unknown command: ${external(command ?? '')}`);
  }
}
