/** Types of the document `--format json` writes, and of what commands hand to it. */

import type { ERROR_CODES } from '../cli-contract.js';
import type { AppliedChange, ApplySummary } from './apply.js';
import type { OwnerScope } from './config.js';
import type { InitResult } from './init.js';
import type {
  InspectedApps,
  InspectedCapabilities,
  InspectedMembers,
  InspectedRepositoryPolicy,
} from './inspect.js';
import type { PlanError, SkippedRepository } from './plan.js';
import type { Change } from './repository.js';

/** One of the codes listed with its meaning in the CLI contract. */
export type ErrorCode = keyof typeof ERROR_CODES;

/** Why something did not happen, or something worth knowing about a run. */
export interface Problem {
  code: ErrorCode;
  /** The text as it is, without terminal escaping. */
  message: string;
}

/** Where a command writes the text meant for people. */
export interface Io {
  /** Print one line, or several separated by newlines. */
  say: (line: string) => void;
  /** Where questions are asked. */
  asks: NodeJS.WritableStream;
}

/** What one owner's run of a command produced. */
export interface OwnerRun<Result> {
  status: number;
  result?: Result;
  error?: Problem;
  /** A note already printed about this owner. */
  warning?: Problem;
}

/** A planned change. `from` and `to` are absent when they could not be read. */
export type OutputChange = Omit<Change, 'from' | 'to'> & {
  from?: unknown;
  to?: unknown;
};

/** A change and what became of it. */
export type OutputOutcome = Omit<AppliedChange, 'from' | 'to'> & {
  from?: unknown;
  to?: unknown;
};

/** The result of `plan` for one owner. */
export interface PlanOutput {
  changes: OutputChange[];
  blocked: OutputChange[];
  errors: PlanError[];
  scanned: number;
  skipped?: SkippedRepository[];
}

/** The result of `apply`, with or without `--plan`, for one owner. */
export interface ApplyOutput {
  summary: ApplySummary;
  outcomes: OutputOutcome[];
  blocked: OutputChange[];
  errors: PlanError[];
  skipped: SkippedRepository[];
  /** With `--plan`, the configuration the saved plan was made with. */
  configPath?: string;
  /** The operator did not agree to apply. */
  declined?: boolean;
}

/** One thing `audit` found wrong with a repository. */
export interface AuditFinding {
  repository: string;
  code: ErrorCode;
  message: string;
}

/** The result of `audit` for one owner. */
export interface AuditOutput {
  findings: AuditFinding[];
  /** The recorded types had to be checked and could not be read. */
  unchecked: boolean;
  scanned: number;
}

/** A repository `classify` examined. */
export interface ClassifiedRepository {
  repository: string;
  current: string | null;
  proposed: string | null;
  /** Position, from 1, of the rule that matched. */
  rule?: number;
  /** Why nothing is proposed. */
  reason?: string;
}

/** Whether one proposal was recorded. */
export interface ClassifyOutcome {
  repository: string;
  outcome: 'applied' | 'failed';
  error?: string;
}

/** The result of `classify` for one owner. */
export interface ClassifyOutput {
  proposals: ClassifiedRepository[];
  /** Present when `--apply` wrote, or tried to write. */
  outcomes?: ClassifyOutcome[];
  declined?: boolean;
}

/** One write `properties sync` made. */
export interface PropertyOutcome {
  target: 'schema' | 'values';
  /** The type recorded, for a write of values. */
  type?: string;
  repositories?: string[];
  outcome: 'applied' | 'failed';
  error?: string;
}

/** The result of `properties sync` for one owner. */
export interface PropertiesOutput {
  property: string;
  schema: {
    action: 'unchanged' | 'create' | 'update';
    /** What is written. Absent when unchanged. */
    definition?: Record<string, unknown>;
  };
  /** The values that differ from what is recorded. */
  values: Array<{ repository: string; type: string }>;
  outcomes: PropertyOutcome[];
  declined?: boolean;
}

/** What one operation did to its one target, for one owner. */
export interface OperationOutput<Action extends string = string, Done extends string = string> {
  action: Action;
  /** What was done, or why nothing was. */
  outcome: Done | 'unchanged' | 'declined' | 'refused' | 'failed';
}

/** The result of `members` and `ops members` for one owner. */
export interface MembersOutput extends OperationOutput<
  'invite' | 'remove' | 'convert' | 'withdraw',
  'invited' | 'removed' | 'withdrawn' | 'converted'
> {
  person: string;
}

/** The result of `ops workflow` for one owner. */
export interface WorkflowOutput extends OperationOutput<
  'dispatch' | 'enable' | 'disable',
  'dispatched' | 'enabled' | 'disabled'
> {
  repository: string;
  /** The file name or id that was asked for. */
  workflow: string;
  /** The branch or tag of a dispatch. */
  ref?: string;
  /** The run a dispatch started. */
  run?: number;
}

/** The result of `ops run` for one owner. */
export interface RunOutput extends OperationOutput<'cancel' | 'rerun', 'canceled' | 'restarted'> {
  repository: string;
  run: number;
}

/** A self-hosted runner as listed. */
export interface RunnerSummary {
  name: string;
  os: string;
  labels: string[];
  status: string;
  busy: boolean;
  /** The id of its runner group, when GitHub says it. */
  groupId?: number;
  version?: string;
}

/** The result of `ops runners list` for one owner. */
export interface RunnerListOutput extends OperationOutput<'list', 'listed'> {
  /** Absent for the runners of the organization. */
  repository?: string;
  runners?: RunnerSummary[];
}

/** The result of `ops runners remove` for one owner. */
export interface RunnerRemovalOutput extends OperationOutput<'remove', 'removed'> {
  repository?: string;
  runner: string;
}

/** One delivery of a webhook, without what was sent or answered. */
export interface DeliverySummary {
  /** Text, since it can exceed the integers JSON numbers hold exactly. */
  id: string;
  event: string;
  action?: string;
  status: string;
  /** The HTTP status the receiver answered with. */
  code: number;
  deliveredAt: string;
  redelivery: boolean;
}

/** The result of `ops webhooks deliveries` for one owner. */
export interface DeliveryListOutput extends OperationOutput<'deliveries', 'listed'> {
  repository?: string;
  /** The address of the webhook without credentials, query or fragment. */
  url: string;
  /** Newest first. */
  deliveries?: DeliverySummary[];
}

/** The result of `ops webhooks redeliver` for one owner. */
export interface RedeliveryOutput extends OperationOutput<'redeliver', 'redelivered'> {
  repository?: string;
  url: string;
  delivery: string;
}

/** A limit on interactions in force. */
export interface InteractionLimit {
  limit: string;
  /** Where it is set: `repository`, `organization` or `user`. */
  origin: string;
  expiresAt?: string;
}

/** The result of `ops interactions` for one owner. */
export interface InteractionsOutput extends OperationOutput<
  'show' | 'limit' | 'clear',
  'shown' | 'limited' | 'cleared'
> {
  /** Absent for the organization. */
  repository?: string;
  /** What was in force when it was read, `null` for no limit. Absent when not read. */
  inForce?: InteractionLimit | null;
  /** What `limit` asked for. */
  requested?: { limit: string; duration: string };
}

/** The result of `inspect config` for one owner. */
export interface InspectConfigOutput {
  resolved: OwnerScope;
  /** With `--repo`, what applies to that repository. */
  repository?: InspectedRepositoryPolicy;
}

/** The result of `inspect members` for one owner. */
export type InspectMembersOutput = Omit<InspectedMembers, 'owner'>;

/** The result of `inspect apps` for one owner. */
export type InspectAppsOutput = Omit<InspectedApps, 'owner'>;

/** The result of `config validate`. */
export interface ValidateOutput {
  version: number;
  owners: Array<{ owner: string; types: number; repos: number }>;
}

/** The result of `config migrate`. */
export interface MigrateOutput {
  changed: boolean;
  written: boolean;
  files: Array<{
    path: string;
    /** The new text, when the file was not written. */
    text?: string;
  }>;
}

/** One owner's part of a document. */
export interface OwnerEntry<Result> {
  owner: string;
  /** Absent for an owner that was not run. */
  exitCode?: number;
  result?: Result;
  error?: Problem;
  warnings?: Problem[];
}

/** What an `edit` command does, which is its last word. */
export type EditAction =
  | 'set'
  | 'unset'
  | 'create'
  | 'update'
  | 'delete'
  | 'add'
  | 'remove'
  | 'grant'
  | 'revoke'
  | 'define';

/** The result of an `edit` command for one owner. */
export interface EditOutput extends OperationOutput<EditAction, 'changed'> {
  repository?: string;
  /** The key, with `organization.` in front when it names no repository. */
  key: string;
  /** The absolute path of the file the key is edited in, once it is known. */
  file?: string;
  /** Whether that file is one the root configuration imports, which others may import too. */
  imported?: boolean;
  /** Whether the file was written. */
  fileChanged: boolean;
  /** The lines of the file the edit takes out and puts in. */
  diff: { removed: string[]; added: string[] };
  /** The changes the edit causes. */
  changes: OutputChange[];
  outcomes: OutputOutcome[];
  /** Changes that were pending without the edit and are not applied. */
  pending: number;
}

/** What every document holds. */
export interface DocumentHeader {
  schemaVersion: 2;
  octoformVersion: string;
  /** The exit code of the process. */
  exitCode: number;
  warnings?: Problem[];
  /** Why the run ended before any owner. */
  error?: Problem;
}

export interface PlanDocument extends DocumentHeader {
  command: 'plan';
  owners: Array<OwnerEntry<PlanOutput>>;
}

export interface ApplyDocument extends DocumentHeader {
  command: 'apply';
  owners: Array<OwnerEntry<ApplyOutput>>;
}

export interface AuditDocument extends DocumentHeader {
  command: 'audit';
  owners: Array<OwnerEntry<AuditOutput>>;
}

export interface ClassifyDocument extends DocumentHeader {
  command: 'classify';
  owners: Array<OwnerEntry<ClassifyOutput>>;
}

export interface PropertiesDocument extends DocumentHeader {
  command: 'properties sync';
  owners: Array<OwnerEntry<PropertiesOutput>>;
}

export interface MembersDocument extends DocumentHeader {
  command:
    | 'members invite'
    | 'members remove'
    | 'members convert'
    | 'ops members invite'
    | 'ops members remove'
    | 'ops members convert'
    | 'ops members withdraw';
  owners: Array<OwnerEntry<MembersOutput>>;
}

export interface WorkflowDocument extends DocumentHeader {
  command: 'ops workflow dispatch' | 'ops workflow enable' | 'ops workflow disable';
  owners: Array<OwnerEntry<WorkflowOutput>>;
}

export interface RunDocument extends DocumentHeader {
  command: 'ops run cancel' | 'ops run rerun';
  owners: Array<OwnerEntry<RunOutput>>;
}

export interface RunnerListDocument extends DocumentHeader {
  command: 'ops runners list';
  owners: Array<OwnerEntry<RunnerListOutput>>;
}

export interface RunnerRemovalDocument extends DocumentHeader {
  command: 'ops runners remove';
  owners: Array<OwnerEntry<RunnerRemovalOutput>>;
}

export interface DeliveryListDocument extends DocumentHeader {
  command: 'ops webhooks deliveries';
  owners: Array<OwnerEntry<DeliveryListOutput>>;
}

export interface RedeliveryDocument extends DocumentHeader {
  command: 'ops webhooks redeliver';
  owners: Array<OwnerEntry<RedeliveryOutput>>;
}

export interface InteractionsDocument extends DocumentHeader {
  command: 'ops interactions show' | 'ops interactions limit' | 'ops interactions clear';
  owners: Array<OwnerEntry<InteractionsOutput>>;
}

export interface EditDocument extends DocumentHeader {
  command:
    | 'edit set'
    | 'edit unset'
    | 'edit team create'
    | 'edit team update'
    | 'edit team delete'
    | 'edit team add'
    | 'edit team remove'
    | 'edit role grant'
    | 'edit role revoke'
    | 'edit access grant'
    | 'edit access revoke'
    | 'edit property set'
    | 'edit property unset'
    | 'edit property define'
    | 'edit property delete'
    | 'edit ruleset create'
    | 'edit ruleset update';
  owners: Array<OwnerEntry<EditOutput>>;
}

export interface InspectAppsDocument extends DocumentHeader {
  command: 'inspect apps';
  owners: Array<OwnerEntry<InspectAppsOutput>>;
}

export interface InspectConfigDocument extends DocumentHeader {
  command: 'inspect config';
  owners: Array<OwnerEntry<InspectConfigOutput>>;
}

export interface InspectCapabilitiesDocument extends DocumentHeader {
  command: 'inspect capabilities';
  owners: Array<OwnerEntry<InspectedCapabilities>>;
}

export interface InspectMembersDocument extends DocumentHeader {
  command: 'inspect members';
  owners: Array<OwnerEntry<InspectMembersOutput>>;
}

export interface ValidateDocument extends DocumentHeader {
  command: 'config validate';
  result?: ValidateOutput;
}

export interface InitDocument extends DocumentHeader {
  command: 'init';
  result?: InitResult;
}

/** The document of `config migrate`. */
export interface MigrateDocument extends DocumentHeader {
  command: 'config migrate';
  result?: MigrateOutput;
}

/** A run that did not reach a command it knows. */
export interface FailureDocument extends DocumentHeader {
  /** The words that were typed where a command goes. */
  command: string;
  error: Problem;
}

/** The one document a run with `--format json` writes to stdout. */
export type CliOutput =
  | PlanDocument
  | InitDocument
  | ApplyDocument
  | AuditDocument
  | ClassifyDocument
  | PropertiesDocument
  | MembersDocument
  | WorkflowDocument
  | RunDocument
  | RunnerListDocument
  | RunnerRemovalDocument
  | DeliveryListDocument
  | RedeliveryDocument
  | InteractionsDocument
  | EditDocument
  | InspectAppsDocument
  | InspectConfigDocument
  | InspectCapabilitiesDocument
  | InspectMembersDocument
  | ValidateDocument
  | MigrateDocument
  | FailureDocument;
