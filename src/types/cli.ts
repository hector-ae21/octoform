/** Types describing the stable customer-facing command-line contract. */

import type { OwnerScope } from './config.js';
import type { EditCommandName } from './edit.js';
import type { InitFamily } from './init.js';
import type { InteractionDuration, InteractionGroup, InteractionRequest } from './operations.js';
import type { Problem } from './output.js';

/** A command-line option exposed by Octoform. */
export interface CliOptionContract {
  id: string;
  syntax: string;
  description: string;
  default?: string;
  /** The only values it accepts, when the set is closed and every command shares it. */
  values?: readonly string[];
}

/** The closed set of values one command accepts for an option. */
export interface CliChoiceContract {
  values: readonly string[];
  /** The one taken when the option is not given. */
  default?: string;
}

/** A supported command or command path. */
export interface CliCommandContract {
  path: string[];
  usage: string;
  summary: string;
  mode: 'read-only' | 'confirmed-write' | 'conditional-write' | 'write';
  options: string[];
  /** Options that have an effect only beside another one, by option id. */
  requires?: Record<string, string>;
  /**
   * By the id of an option that switches the command to another form, the only
   * options that form uses.
   */
  forms?: Record<string, string[]>;
  /** By option id, where commands accept different sets for the same option. */
  choices?: Record<string, CliChoiceContract>;
  classicScopes: string[];
  mutationClassicScopes?: string[];
}

/** Stable customer-facing command-line contract. */
export interface CliContract {
  schemaVersion: number;
  executable: string;
  summary: string;
  commands: CliCommandContract[];
  options: CliOptionContract[];
  credentials: Array<{
    names: string[];
    sensitive: true;
    description: string;
  }>;
  exitCodes: Array<{
    code: number;
    meaning: string;
  }>;
  errorCodes: Array<{
    code: string;
    meaning: string;
  }>;
  notes: string[];
}

/** What the command line asked for. */
export interface CliArguments {
  /** Every `--repo` given, in order. */
  repos?: string[];
  /** Every `--include` given, in order. */
  include?: InitFamily[];
  command?: string;
  subcommand?: string;
  /** The third word, which `ops` and the `edit` commands of a resource take. */
  action?: string;
  /** The key of `edit`. */
  key?: string;
  /** The value of `edit set`, as typed. */
  value?: string;
  from?: string;
  team?: string;
  name?: string;
  description?: string;
  privacy?: 'secret' | 'closed';
  parent?: string;
  permission?: string;
  property?: string;
  /** Each `--value`. */
  values?: string[];
  ruleset?: string;
  noYamlSync: boolean;
  version: boolean;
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
  workflow?: string;
  ref?: string;
  /** Each `--input`, as its name and value. */
  inputs?: Array<[string, string]>;
  run?: number;
  failed: boolean;
  runner?: string;
  url?: string;
  /** The id as typed: it can exceed the integers a number holds exactly. */
  delivery?: string;
  to?: InteractionGroup;
  duration?: InteractionDuration;
  format: 'text' | 'json';
  /** The options given, by their id in the CLI contract. */
  flags: string[];
}

/** A command that asks GitHub, with what only that command takes. */
export type OnlineCommand =
  | { name: 'audit' | 'plan' | 'apply' | 'classify' | 'properties' }
  | { name: 'members'; action: 'invite' | 'remove' | 'convert' | 'withdraw'; login: string }
  | { name: 'workflow'; action: 'dispatch' | 'enable' | 'disable'; workflow: string }
  | { name: 'run'; action: 'cancel' | 'rerun'; run: number }
  | { name: 'runners'; action: 'list' }
  | { name: 'runners'; action: 'remove'; runner: string }
  | { name: 'webhooks'; action: 'deliveries'; url: string }
  | { name: 'webhooks'; action: 'redeliver'; url: string; delivery: string }
  | { name: 'interactions'; action: 'show' | 'clear' }
  | { name: 'interactions'; action: 'limit'; requested: InteractionRequest }
  | { name: 'inspect'; listing: 'apps' | 'capabilities' | 'members' }
  | { name: 'edit'; action: 'set' | 'unset'; key: string; value?: unknown; from?: string }
  | { name: 'edit'; action: 'resource'; command: EditCommandName };

/** Why the arguments name no command that can run. */
export interface UsageRefusal {
  refusal: string;
  code: 'usage.unknown-command' | 'usage.missing-value' | 'usage.invalid-value';
}

/** The owners and, when narrowed, the single repository name a run should touch. */
export interface Selection {
  owners: OwnerScope[];
  repoName?: string;
}

/** What one owner's run of a command reported, for isolation and the cross-owner summary. */
export interface CommandOutcome {
  status: number;
  /** Present for plan and apply, whose results reduce to stable named counts. */
  summary?: Record<string, number>;
  /** What this owner contributes to the document. */
  result?: object;
  error?: Problem;
}
