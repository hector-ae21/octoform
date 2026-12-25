/** Which command that asks GitHub the arguments name. */

import { parseValue } from '../commands/edit.js';
import { EDIT_COMMANDS, missingOption } from '../commands/edit-resources.js';
import { urlProblem } from '../config/shape.js';
import { external } from '../report/format.js';
import type {
  CliArguments,
  EditCommandName,
  EditOption,
  OnlineCommand,
  UsageRefusal,
} from '../types/index.js';

/**
 * The command to run, or why the arguments name none. It reads nothing but the
 * arguments, so a refusal comes before any configuration, token or request.
 */
export function onlineCommand(args: CliArguments): OnlineCommand | UsageRefusal {
  const { command, subcommand } = args;
  if (command === 'ops') return operationCommand(args);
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
      return membership(subcommand, args.user, command);
    case 'inspect':
      return subcommand === 'apps' || subcommand === 'members' || subcommand === 'capabilities'
        ? { name: command, listing: subcommand }
        : wrongSubcommand('inspect config | inspect capabilities | inspect members | inspect apps');
    case 'edit':
      return subcommand === 'set' || subcommand === 'unset'
        ? editCommand(subcommand, args)
        : resourceCommand(args, wrongSubcommand);
    default:
      return refused(`Unknown command: ${external(command ?? '')}`);
  }
}

/** `edit set` takes a key and one value, typed or from a file; `unset` a key. */
function editCommand(
  action: 'set' | 'unset',
  { key, value, from }: CliArguments,
): OnlineCommand | UsageRefusal {
  const needs = (what: string): UsageRefusal =>
    refused(`edit ${action} needs ${what}.`, 'usage.missing-value');
  if (!key) return needs('a key');
  if (action === 'unset') return { name: 'edit', action, key };
  if (value !== undefined && from !== undefined) {
    return refused('edit set takes a value or --from, not both.', 'usage.invalid-value');
  }
  if (from !== undefined) return { name: 'edit', action, key, from };
  if (value === undefined) return needs('a value or --from <file>');
  const parsed = parseValue(value, 'The value');
  return parsed === null || parsed === undefined
    ? needs('a value; to stop managing a key, use "octoform edit unset"')
    : { name: 'edit', action, key, value: parsed };
}

/** `edit <resource> <verb>`, with the options that command has to be given. */
function resourceCommand(
  args: CliArguments,
  wrongSubcommand: (choices: string) => UsageRefusal,
): OnlineCommand | UsageRefusal {
  const { subcommand, action } = args;
  if (subcommand === 'ruleset' && action === 'delete') {
    return refused(
      'The configuration cannot express deleting a ruleset: one that is left out is not managed. ' +
        'Delete it on GitHub, and take its entry out of the file.',
    );
  }
  const names = Object.keys(EDIT_COMMANDS) as EditCommandName[];
  const command = names.find((name) => name === `${subcommand} ${action}`);
  if (command === undefined) {
    const verbs = names.filter((name) => name.startsWith(`${subcommand} `));
    if (verbs.length === 0) {
      const resources = [...new Set(names.map((name) => name.split(' ')[0]))].join(' | ');
      return wrongSubcommand(`edit set | edit unset | edit ${resources}`);
    }
    return refused(
      action
        ? `Unknown subcommand: edit ${subcommand} ${external(action)}`
        : `edit ${subcommand} needs a subcommand: ${verbs.map((name) => name.split(' ')[1]).join(' | ')}`,
    );
  }
  const given = (option: EditOption): boolean =>
    (option === 'value' ? args.values : args[option]) !== undefined;
  const missing = missingOption(command, given);
  return missing
    ? refused(missing.message, missing.code)
    : { name: 'edit', action: 'resource', command };
}

function refused(
  refusal: string,
  code: UsageRefusal['code'] = 'usage.unknown-command',
): UsageRefusal {
  return { refusal, code };
}

function membership(
  action: 'invite' | 'remove' | 'convert' | 'withdraw',
  user: string | undefined,
  command: string,
): OnlineCommand | UsageRefusal {
  return user
    ? { name: 'members', action, login: user }
    : refused(
        `${command} needs --user <login>: these commands are about one person.`,
        'usage.missing-value',
      );
}

/** The operation `ops <area> <action>` names, with the target it has to be given. */
function operationCommand(args: CliArguments): OnlineCommand | UsageRefusal {
  const {
    subcommand: area,
    action,
    user,
    repo,
    workflow,
    run,
    runner,
    url,
    delivery,
    to,
    duration,
  } = args;
  const choose = (typed: string | undefined, level: string, choices: string): UsageRefusal =>
    refused(
      typed
        ? `Unknown subcommand: ${level} ${external(typed)}`
        : `${level} needs a subcommand: ${choices}`,
    );
  const needs = (option: string): UsageRefusal =>
    refused(`ops ${area} ${action} needs ${option}.`, 'usage.missing-value');

  switch (area) {
    case 'members':
      return action === 'invite' ||
        action === 'remove' ||
        action === 'convert' ||
        action === 'withdraw'
        ? membership(action, user, 'ops members')
        : choose(action, 'ops members', 'invite | remove | convert | withdraw');
    case 'workflow':
      if (action !== 'dispatch' && action !== 'enable' && action !== 'disable') {
        return choose(action, 'ops workflow', 'dispatch | enable | disable');
      }
      if (!repo) return needs('--repo <name>');
      return workflow ? { name: area, action, workflow } : needs('--workflow <file|id>');
    case 'run':
      if (action !== 'cancel' && action !== 'rerun') {
        return choose(action, 'ops run', 'cancel | rerun');
      }
      if (!repo) return needs('--repo <name>');
      return run === undefined ? needs('--run <id>') : { name: area, action, run };
    case 'runners':
      if (action === 'list') return { name: area, action };
      if (action !== 'remove') return choose(action, 'ops runners', 'list | remove');
      return runner ? { name: area, action, runner } : needs('--runner <name>');
    case 'webhooks':
      if (action !== 'deliveries' && action !== 'redeliver') {
        return choose(action, 'ops webhooks', 'deliveries | redeliver');
      }
      if (!url) return needs('--url <address>');
      {
        const problem = urlProblem(url);
        if (problem) return refused(`--url must be ${problem}.`, 'usage.invalid-value');
      }
      if (action === 'deliveries') return { name: area, action, url };
      return delivery ? { name: area, action, url, delivery } : needs('--delivery <id>');
    case 'interactions':
      if (action === 'show' || action === 'clear') return { name: area, action };
      if (action !== 'limit') return choose(action, 'ops interactions', 'show | limit | clear');
      if (!to) return needs('--to <group>');
      return duration
        ? { name: area, action, requested: { limit: to, duration } }
        : needs('--for <duration>');
    default:
      return choose(
        area,
        'ops',
        'ops members | ops workflow | ops run | ops runners | ops webhooks | ops interactions',
      );
  }
}
