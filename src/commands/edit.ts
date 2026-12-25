/**
 * Change one key of the configuration, and apply what the change causes.
 *
 * The configuration is edited in memory, loaded and planned before anything is
 * written. The file is written first, and GitHub is changed after it.
 */

import { readFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isAlias, isNode, parse, parseDocument, visit } from 'yaml';
import type { Octokit } from '@octokit/rest';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import { findCredentialShapedValue } from '../config/credential-scan.js';
import { sourceDigest } from '../config/digest.js';
import { checkEffect } from '../config/edit/effect.js';
import { parseEditKey } from '../config/edit/key.js';
import { countComments } from '../config/edit/layout.js';
import { locateEdit } from '../config/edit/locate.js';
import { editYaml } from '../config/edit/text.js';
import { isReadOnly, writeConfiguration, writeProblem } from '../config/edit/write.js';
import {
  ConfigError,
  isConfigurationFile,
  loadConfigWithOverrides,
  loadConfigWithSources,
  resolvePolicy,
} from '../config/resolve.js';
import { valueAt } from '../config/edit/data.js';
import { single } from './edit-resources.js';
import { sameName } from '../core/names.js';
import { detectOwnerKind, readPropertyValues } from '../github/client.js';
import { lineChanges, unifiedDifference } from '../report/edit.js';
import { asShown, asWritten, external, groupByRepo, printable } from '../report/format.js';
import { TEXT_IO, complain } from '../report/io.js';
import { reportOutcomes } from '../report/outcomes.js';
import { reportSkipped } from '../report/plan.js';
import { openRepository } from '../shared/target.js';
import { holdsSecret } from '../secrets/redaction.js';
import { rememberReads } from '../transports/remember.js';
import { refusedToken } from '../transports/resilience.js';
import { checkAvailability } from './availability.js';
import {
  confirmChanges,
  formatListed,
  recapDestructive,
  refuseUnauthorized,
  riskSummary,
} from './confirmation.js';
import { executeChanges, outcomeStatus } from './execute.js';
import { plan } from './plan.js';
import type {
  Change,
  EditKey,
  EditOptions,
  EditOutput,
  EditRequest,
  EditRunResult,
  EditTarget,
  EffectProblem,
  ErrorCode,
  Io,
  KeyEdit,
  OwnerScope,
  PlanResult,
  PreparedEdit,
  RepoState,
  ResolvedConfig,
} from '../types/index.js';

export type { EditOptions, EditRequest, EditRunResult } from '../types/index.js';

/**
 * Read the value of `--from`: the whole content of one configuration file.
 *
 * @throws ConfigError without quoting the file.
 */
export function readValueFile(path: string): unknown {
  if (!isConfigurationFile(path)) {
    throw new ConfigError(
      `--from has to name a readable .yml, .yaml or .json file, not "${external(path)}".`,
      'config.not-found',
    );
  }
  return parseYaml(readFileSync(path, 'utf8'), `The file of --from`);
}

const notOneValue = (from: string): ConfigError =>
  new ConfigError(
    `${from} is not one YAML value. Quote a text that YAML reads otherwise.`,
    'usage.invalid-value',
  );

function parseYaml(text: string, from: string): unknown {
  try {
    return parse(text, { logLevel: 'error' }) as unknown;
  } catch {
    throw notOneValue(from);
  }
}

/** Whether YAML would leave part of a text out of the value it reads. */
function dropsText(text: string): boolean {
  const document = parseDocument(text, { logLevel: 'error' });
  const commented = ({
    comment,
    commentBefore,
  }: {
    comment?: string | null;
    commentBefore?: string | null;
  }): boolean => typeof comment === 'string' || typeof commentBefore === 'string';
  let drops = document.warnings.length > 0 || commented(document);
  visit(document, (_, node) => {
    if (!isNode(node)) return undefined;
    drops ||= isAlias(node) || node.anchor !== undefined || commented(node);
    return drops ? visit.BREAK : undefined;
  });
  return drops;
}

/**
 * Read a value typed on the command line as YAML.
 *
 * @param text - What was typed.
 * @param from - How to name it in the refusal, which never quotes it.
 * @throws ConfigError when it is not one YAML value, or holds a comment, an
 *   anchor, an alias or an unknown tag.
 */
export function parseValue(text: string, from: string): unknown {
  const value = parseYaml(text, from);
  if (dropsText(text)) throw notOneValue(from);
  return value;
}

/** The key with `organization.` in front when it names no repository. */
function fullKey({ key, repo }: EditRequest): string {
  if (repo !== undefined || /^organization($|[.[])/.test(key)) return key;
  return key.startsWith('[') ? `organization${key}` : `organization.${key}`;
}

/**
 * Check a request as far as it can be without a configuration or GitHub.
 *
 * @throws ConfigError when the key or the value cannot be used. Neither is
 *   repeated when it looks like a credential.
 */
export function prepareEdit(request: EditRequest): PreparedEdit {
  const { action, repo, value } = request;
  const given = { key: request.key, repo, value };
  if (findCredentialShapedValue(given) !== undefined) {
    throw new ConfigError(
      'The key or the value looks like a GitHub token and was rejected. A configuration file ' +
        'must never hold a credential.',
      'usage.invalid-value',
    );
  }
  if (holdsSecret(given)) {
    throw new ConfigError(
      'The key or the value holds a secret of this run and was rejected. A configuration file ' +
        'must never hold a credential.',
      'usage.invalid-value',
    );
  }
  const text = fullKey(request);
  const key = parseEditKey(text, repo);
  if (action === 'unset') return single(action, key, { op: 'unset' });
  if (value === undefined || value === null) {
    throw new ConfigError(
      'edit set needs a value. To stop managing a key, use "octoform edit unset".',
      'usage.missing-value',
    );
  }
  return single(action, key, { op: 'set', value });
}

/**
 * Change one key of the configuration of an owner and apply the changes that
 * causes.
 *
 * Nothing is written when the edited configuration does not load, does not mean
 * what was asked, or needs a change that is blocked. Destructive changes need
 * the owner login typed, or `allowDestructive`.
 *
 * @param configPath - The root configuration file.
 * @param owner - The login of the account.
 * @throws ConfigError when the request or the edited configuration is invalid.
 */
export async function edit(
  octokit: Octokit,
  configPath: string,
  owner: string,
  request: EditRequest,
  options: EditOptions = {},
): Promise<EditRunResult> {
  return await editOwner(octokit, configPath, owner, prepareEdit(request), options, TEXT_IO);
}

/** Why a run stops before anything is written, as its result says it. */
interface Stop {
  readonly status: number;
  readonly outcome: 'refused' | 'failed';
  readonly code: ErrorCode;
  readonly message: string;
}

/** A refusal, printed as it is returned. */
function refusal(code: ErrorCode, message: string, status = EXIT_BLOCKED): Stop {
  complain(asShown(message));
  return { status, outcome: 'refused', code, message: asWritten(message) };
}

function described(problem: EffectProblem, key: EditKey): string {
  const named = `"${external(key.text)}"`;
  switch (problem.reason) {
    case 'hides-inherited':
      return `${named} would start a list that hides the one inherited from ${external(problem.from)}. Set the whole list, or edit ${external(problem.from)} by hand.`;
    case 'overridden':
      return `${named} would have no effect: ${external(problem.file)} decides the value.`;
    case 'not-applied':
      return `${named} would not hold what was asked once the configuration is merged.`;
    case 'changes-other':
      return `Editing ${named} would also change ${external(problem.where)}.`;
  }
}

function ownerIn(config: ResolvedConfig, owner: string): OwnerScope {
  return config.owners.find((scope) => sameName(scope.owner, owner)) as OwnerScope;
}

/** The repository as GitHub records it, when it may be edited. */
async function openTarget(
  octokit: Octokit,
  scope: OwnerScope,
  key: EditKey,
  repository: string,
): Promise<RepoState | Stop> {
  const opened = await openRepository(octokit, scope, repository, {
    allowUnmanaged: key.steps[2]?.name === 'manage',
  });
  if ('error' in opened) {
    const { code, message } = opened.error;
    return { status: opened.status, outcome: opened.outcome as Stop['outcome'], code, message };
  }

  let type: string | undefined;
  const property = scope.classify?.property;
  if (property && (await detectOwnerKind(octokit, scope.owner)) === 'org') {
    const values = await readPropertyValues(octokit, scope.owner, property);
    if (!values && Object.keys(scope.types ?? {}).length > 0) {
      return refusal(
        'github.error',
        `The custom property values of ${external(scope.owner)} cannot be read, so the type of ${external(opened.name)} is unknown.`,
      );
    }
    type = values?.get(opened.name);
  }
  return {
    name: opened.name,
    visibility: (opened.visibility ?? 'private') as RepoState['visibility'],
    archived: opened.archived,
    default_branch: opened.defaultBranch,
    description: null,
    homepage: null,
    topics: [],
    ...(type === undefined ? {} : { type }),
  };
}

/**
 * The owner as it would be if no file declared the keys, which tells what is
 * pending without them. When that configuration does not load, what holds each
 * key is removed instead.
 */
function scopeWithoutKeys(
  root: string,
  files: readonly string[],
  owner: string,
  targets: readonly EditTarget[],
): OwnerScope | undefined {
  const longest = Math.max(...targets.map((target) => target.steps.length - target.keep));
  for (let shorter = 0; shorter < longest; shorter += 1) {
    const overrides = new Map<string, string>();
    for (const file of files) {
      const written = readFileSync(file, 'utf8');
      let text = written;
      for (const { steps, keep } of targets) {
        const length = Math.max(keep + 1, steps.length - shorter);
        const removed = editYaml(text, steps.slice(0, length), { op: 'unset' }, { keep });
        if (removed.ok) text = removed.text;
      }
      if (text !== written) overrides.set(file, text);
    }
    try {
      return ownerIn(loadConfigWithOverrides(root, overrides).config, owner);
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
    }
  }
  return undefined;
}

/** The owner as the given edits would leave it, when that configuration loads. */
function scopeWith(root: string, owner: string, edits: readonly KeyEdit[]): OwnerScope | undefined {
  const texts = new Map<string, string>();
  for (const { key, operation } of edits) {
    const located = locateEdit(root, owner, key);
    if (!located.ok) continue;
    const { file, steps, keep } = located.target;
    const text = texts.get(file) ?? readFileSync(file, 'utf8');
    const edited = editYaml(text, steps, operation, { keep });
    if (edited.ok) texts.set(file, edited.text);
  }
  try {
    return ownerIn(loadConfigWithOverrides(root, texts).config, owner);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return undefined;
  }
}

/** A file of the configuration as it is, and as the edits of a command leave it. */
interface Draft {
  readonly file: string;
  readonly text: string;
  next: string;
}

/** Make the edits one after another on the text of the files that hold them. */
function editFiles(
  root: string,
  owner: string,
  edits: readonly KeyEdit[],
  sync: boolean,
): { targets: EditTarget[]; drafts: Draft[] } | Stop {
  const targets: EditTarget[] = [];
  const drafts = new Map<string, Draft>();
  for (const { key, operation } of edits) {
    const located = locateEdit(root, owner, key);
    if (!located.ok) {
      const { detail, reason } = located.refusal;
      const unknown = reason === 'unknown-owner';
      return refusal(
        unknown ? 'config.unknown-selection' : 'config.not-editable',
        detail,
        unknown ? EXIT_USAGE_ERROR : EXIT_BLOCKED,
      );
    }
    const { target } = located;
    const { file } = target;
    targets.push(target);
    let draft = drafts.get(file);
    if (!draft) {
      const problem = sync ? writeProblem(file) : undefined;
      if (problem !== undefined) {
        return refusal('config.not-editable', `${external(file)} cannot be written: ${problem}.`);
      }
      const bytes = readFileSync(file);
      const text = bytes.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(bytes)) {
        return refusal(
          'config.not-editable',
          `${external(file)} is not UTF-8, so it is not edited.`,
        );
      }
      draft = { file, text, next: text };
      drafts.set(file, draft);
    }
    const edited = editYaml(draft.next, target.steps, operation, { keep: target.keep });
    if (!edited.ok) {
      const { reason, detail, line } = edited.refusal;
      const where = `${external(file)}${line === undefined ? '' : ` line ${line}`}: ${detail}.`;
      return reason === 'unsupported-value' || reason === 'name-mismatch'
        ? refusal('usage.invalid-value', where, EXIT_USAGE_ERROR)
        : refusal('config.not-editable', `${where} Edit it by hand.`);
    }
    draft.next = edited.text;
  }
  const changed = [...drafts.values()].filter((draft) => draft.next !== draft.text);
  if (changed.length > 1) {
    return refusal(
      'config.not-editable',
      `What this command edits is declared in several files (${changed
        .map((draft) => external(draft.file))
        .join(', ')}). Edit it by hand, or one key at a time with "octoform edit set".`,
    );
  }
  return { targets, drafts: changed.length > 0 ? changed : [...drafts.values()].slice(0, 1) };
}

const itemsOf = ({ changes, blocked }: PlanResult): Change[] => [...changes, ...blocked];

/** Whether two changes would do the same. */
function alike(one: Change, other: Change): boolean {
  const effect = ({ key, repo, operation, from, to, payload, blocked }: Change): unknown[] => [
    key,
    repo,
    operation,
    from,
    to,
    payload,
    blocked,
  ];
  return isDeepStrictEqual(effect(one), effect(other));
}

/** Whether a plan holds a change, compared by what it would do. */
function has(result: PlanResult, change: Change): boolean {
  return itemsOf(result).some((other) => alike(other, change));
}

/** A key as changes are named, without the repository it belongs to. */
function changeKey({ steps, repository }: EditKey): string {
  return steps
    .slice(repository === undefined ? 0 : 2)
    .map((step) => step.name)
    .join('.');
}

/**
 * A change that would take along a difference pending on the same object: an
 * update of more than what was edited, to something that differs from GitHub
 * without the edit too, and differently. A membership holds one role, so there
 * is nothing for it to take along.
 */
function carried(
  changes: readonly Change[],
  was: PlanResult,
  bare: PlanResult,
  edits: readonly KeyEdit[],
): Change | undefined {
  const edited = edits.map(({ key }) => changeKey(key).toLowerCase());
  const covered = (name: string): boolean =>
    edited.some((key) => name === key || name.startsWith(`${key}.`));
  return changes.find(
    (change) =>
      change.operation === 'update' &&
      !covered(change.key.toLowerCase()) &&
      !change.key.startsWith('organization.membership.') &&
      itemsOf(was).some((other) => other.id === change.id) &&
      itemsOf(bare).some((other) => other.id === change.id && !alike(other, change)),
  );
}

/** Print the changes as `apply` lists them. */
function listChanges(changes: readonly Change[], heading: string, io: Io): void {
  io.say(heading);
  io.say(`${riskSummary(changes)}\n`);
  for (const [name, group] of groupByRepo([...changes])) {
    io.say(`  ${printable(name)}`);
    for (const change of group) io.say(`    ${formatListed(change)}`);
    io.say('');
  }
}

/** Whether every source file still holds what the run read. */
function unchanged(digests: Record<string, string>): boolean {
  return Object.entries(digests).every(([file, digest]) => {
    try {
      return sourceDigest(readFileSync(file, 'utf8')) === digest;
    } catch {
      return false;
    }
  });
}

/**
 * Whether a change is about what the edits are made to: the key itself, what is
 * under it, or something above it that holds it as a whole. The membership of a
 * team goes with the team, and the holders of a role are one object.
 */
function concerns(change: Change, edits: readonly KeyEdit[]): boolean {
  const planned = change.key.toLowerCase();
  const within = (object: string): boolean => {
    const name = object.toLowerCase();
    return planned === name || planned.startsWith(`${name}.`) || name.startsWith(`${planned}.`);
  };
  return edits.some(({ key }) => {
    const [root, family, name, field] = key.steps.map((step) => step.name);
    if (root === 'organization' && family === 'roles' && name !== undefined) {
      return within(`organization.roles.${name}`);
    }
    if (root === 'organization' && family === 'teams') {
      const team = name === undefined ? 'organization.teams' : `organization.teams.${name}`;
      const members =
        name === undefined ? 'organization.membership' : `organization.membership.${name}`;
      if (field === 'membership') return within(members) || planned === team.toLowerCase();
      if (field === undefined || field === 'mode') return within(team) || within(members);
    }
    return within(changeKey(key));
  });
}

/** What the run says when the plan of the edit holds no change. */
function quietOutcome(
  prepared: PreparedEdit,
  after: OwnerScope,
  repo: RepoState | undefined,
  fileChanges: boolean,
  pending: boolean,
): string {
  if (!fileChanges) return 'Nothing to change.';
  const unmatched = 'Only the file changes. What is pending on what was edited stays pending.';
  if (prepared.action !== 'unset') {
    return pending ? unmatched : 'GitHub already matches, so only the file changes.';
  }
  const declared = repo
    ? valueAt(resolvePolicy(after, repo), prepared.key.steps.slice(2))
    : valueAt(after.organization, prepared.key.steps.slice(1));
  if (declared === undefined) return 'GitHub keeps what it has, and Octoform no longer manages it.';
  return pending
    ? unmatched
    : 'A wider layer still declares it and GitHub already matches it, so only the file changes.';
}

/** {@link edit} on a checked request, printing and asking where `io` says. */
export async function editOwner(
  octokit: Octokit,
  configPath: string,
  owner: string,
  prepared: PreparedEdit,
  options: EditOptions,
  target: Io,
): Promise<EditRunResult> {
  /** Whether what was said last left a blank line. */
  let spaced = false;
  const io: Io = {
    asks: target.asks,
    say: (line) => {
      spaced = line === '' || line.endsWith('\n');
      target.say(line);
    },
  };
  const gap = (): void => {
    if (!spaced) io.say('');
  };
  const { action, key } = prepared;
  const sync = options.yamlSync ?? true;
  const output: EditOutput = {
    ...(key.repository === undefined ? {} : { repository: key.repository }),
    key: key.text,
    action,
    fileChanged: false,
    diff: { removed: [], added: [] },
    outcome: 'unchanged',
    changes: [],
    outcomes: [],
    pending: 0,
  };
  const stop = ({ status, outcome, code, message }: Stop): EditRunResult => ({
    status,
    result: { ...output, outcome },
    error: { code, message },
  });

  const root = resolvePath(configPath);
  const loaded = loadConfigWithSources(root);
  const before = ownerIn(loaded.config, owner);
  const translation = prepared.translate(before ?? { owner });
  const files = editFiles(root, owner, translation.edits, sync);
  if ('code' in files) return stop(files);
  const { targets, drafts } = files;
  const [{ file, text, next: written }] = drafts as [Draft];
  output.file = file;
  const imported = file !== root;
  if (imported) output.imported = true;

  const fileChanges = written !== text;
  const notWritten = (reason: string): Stop => ({
    ...refusal(
      'config.not-written',
      `${external(file)} could not be written, so nothing was applied: ${external(reason)}`,
      EXIT_FAILED,
    ),
    outcome: 'failed',
  });
  if (sync && fileChanges && isReadOnly(file)) return stop(notWritten('it is read-only.'));
  const after = ownerIn(loadConfigWithOverrides(root, new Map([[file, written]])).config, owner);

  let repo: RepoState | undefined;
  if (key.repository !== undefined) {
    const opened = await openTarget(octokit, before, key, key.repository);
    if ('code' in opened) return stop(opened);
    repo = opened;
    output.repository = opened.name;
  }

  const objection = translation.refuse?.(repo);
  if (objection) return stop(refusal(objection.code, objection.message));

  const [first, ...also] = translation.edits as [KeyEdit, ...KeyEdit[]];
  const overriding = targets.find((target) => target.overriding !== undefined)?.overriding;
  const ineffective = checkEffect({
    before,
    after,
    key: first.key,
    edit: first.operation,
    also,
    ...(repo === undefined ? {} : { repo }),
    ...(overriding === undefined ? {} : { overriding }),
  });
  if (ineffective) {
    return stop(refusal('config.edit-ineffective', described(ineffective, key)));
  }

  const without =
    (translation.baseline
      ? scopeWith(root, owner, translation.baseline)
      : scopeWithoutKeys(root, Object.keys(loaded.sourceDigests), owner, targets)) ?? before;
  const only = repo ? { repo: repo.name } : { repos: [], organization: true };
  /** Plan the edited configuration, asking GitHub anew, and tell what the edit causes. */
  const examine = async () => {
    const forget = rememberReads(octokit);
    const plans: PlanResult[] = [];
    try {
      for (const scope of [after, before, without]) {
        plans.push(await plan(octokit, scope, only, { quiet: true }));
      }
    } finally {
      forget();
    }
    /** A reading cut short by a refused token says nothing about the edit. */
    const cutShort = refusedToken(octokit);
    if (cutShort) throw cutShort;
    const [next, was, bare] = plans as [PlanResult, PlanResult, PlanResult];
    const [unread] = plans.flatMap((result) => result.errors);
    if (unread) {
      return refusal(
        'github.error',
        `${external(unread.repo)} could not be examined: ${external(unread.message)}`,
      );
    }
    const pending = itemsOf(next).filter((change) => has(was, change) && has(bare, change));
    const caused = itemsOf(next).filter((change) => !pending.includes(change));
    const { ready, unavailable } = checkAvailability(
      caused.filter((change) => change.blocked === undefined),
    );
    const touched = pending.filter((change) => concerns(change, translation.edits));
    const blocked = [
      ...[...caused, ...touched].filter((change) => change.blocked !== undefined),
      ...unavailable,
    ];
    return {
      next,
      pending,
      touched,
      changes: ready,
      blocked,
      along: carried(ready, was, bare, translation.edits),
      objection: await translation.guard?.(octokit, before.owner, ready),
    };
  };

  const examined = await examine();
  if ('code' in examined) return stop(examined);
  const { next, pending, touched, blocked, along } = examined;
  let { changes } = examined;
  output.pending = pending.length;
  reportSkipped(next.skipped ?? [], io.say);

  const { creation } = translation;
  if (
    creation &&
    [...changes, ...blocked].some(
      (change) => change.operation === 'create' && sameName(change.key, creation.key),
    )
  ) {
    return stop(refusal('run.refused', creation.message));
  }

  if (examined.objection) {
    return stop(refusal(examined.objection.code, examined.objection.message));
  }

  if (blocked.length > 0) {
    listChanges(blocked, `${blocked.length} change(s) of this edit are blocked:`, io);
    output.changes = blocked;
    return stop(
      refusal(
        'run.blocked',
        `Nothing was written or applied: ${blocked
          .map((change) => `${external(change.key)}: ${external(change.blocked ?? '')}`)
          .join('; ')}.`,
      ),
    );
  }
  const waited = new Map(pending.map((change) => [change.id, change.key]));
  for (const change of changes) {
    const first = change.prerequisites.find((id) => waited.has(id));
    if (first === undefined) continue;
    output.changes = changes;
    return stop(
      refusal(
        'run.blocked',
        `"${external(change.key)}" waits for "${external(waited.get(first) ?? '')}", which is pending and not part of this edit. Run "octoform apply" first.`,
      ),
    );
  }

  if (along) {
    output.changes = changes;
    return stop(
      refusal(
        'run.blocked',
        `"${external(along.key)}" has other pending changes that GitHub takes in the same request. Run "octoform plan" and "octoform apply" first.`,
      ),
    );
  }

  output.changes = changes;
  const lines = lineChanges(text, written);
  if (sync && fileChanges) {
    output.diff = {
      removed: lines.filter((line) => line.kind === 'removed').map((line) => line.text),
      added: lines.filter((line) => line.kind === 'added').map((line) => line.text),
    };
    io.say(
      imported
        ? `File: ${printable(file)}, imported by ${printable(root)}. Another configuration may import it too.`
        : `File: ${printable(file)}`,
    );
    for (const line of unifiedDifference(lines)) io.say(line);
    io.say('');
  }
  if (changes.length > 0) listChanges(changes, `${changes.length} change(s) to apply:`, io);
  else io.say(quietOutcome(prepared, after, repo, fileChanges, touched.length > 0));
  if (pending.length > 0) {
    io.say(`${pending.length} other change(s) are pending. Run "octoform plan" to see them.`);
  }
  if (translation.note !== undefined) io.say(`Note: ${translation.note}`);
  const dropped = sync && fileChanges ? countComments(text) - countComments(written) : 0;
  if (dropped > 0) {
    io.say(`Note: this change removes ${dropped} comment(s) under "${external(key.text)}".`);
  }

  const warning =
    !sync && fileChanges
      ? {
          code: 'config.not-synchronized' as const,
          message: `${file} was not written (--no-yaml-sync), so the next "octoform apply" can undo this change.`,
        }
      : undefined;
  const writes = sync && fileChanges;
  const done = (result: Omit<EditRunResult, 'warning'>): EditRunResult => {
    if (!warning) return result;
    complain(`Note: ${printable(warning.message)}`);
    return { ...result, warning };
  };
  if (!writes && changes.length === 0) return done({ status: EXIT_SUCCESS, result: output });

  recapDestructive(changes, io.say);
  const unauthorized = refuseUnauthorized(
    changes,
    options,
    `nothing was written or applied for ${before.owner}`,
  );
  if (unauthorized !== undefined) {
    return done({
      status: EXIT_BLOCKED,
      result: { ...output, outcome: 'refused' },
      error: { code: 'run.needs-permission', message: unauthorized },
    });
  }
  const declined =
    changes.length > 0
      ? await confirmChanges([{ owner: before.owner, changes }], options, io)
      : await confirmWrite(options, io);
  if (declined !== undefined) {
    return done({
      status: EXIT_CHANGES_PENDING,
      result: { ...output, outcome: 'declined' },
      error: { code: 'run.declined', message: declined },
    });
  }

  if (!options.yes) {
    spaced = false;
    const fresh = await examine();
    if ('code' in fresh) return done(stop(fresh));
    const same =
      !fresh.objection &&
      !fresh.along &&
      fresh.blocked.length === 0 &&
      fresh.changes.length === changes.length &&
      fresh.changes.every((change) => changes.some((asked) => alike(asked, change)));
    if (!same) {
      return done(
        stop(
          refusal(
            'run.state-conflict',
            'GitHub changed while the command ran, so nothing was written or applied. Run the command again.',
          ),
        ),
      );
    }
    changes = fresh.changes;
    output.changes = changes;
  }

  if (!unchanged(loaded.sourceDigests)) {
    return stop(
      refusal(
        'config.changed',
        'A configuration file changed while the command ran, so nothing was written or applied.',
      ),
    );
  }
  if (writes) {
    try {
      writeConfiguration(file, written);
    } catch (error) {
      return stop(notWritten((error as Error).message));
    }
    output.fileChanged = true;
    gap();
    io.say(`Wrote ${printable(file)}.`);
  }

  if (changes.length === 0) {
    return done({ status: EXIT_SUCCESS, result: { ...output, outcome: 'changed' } });
  }
  gap();
  const outcomes = await executeChanges(octokit, before.owner, changes);
  reportOutcomes(outcomes, (result) => result.repo ?? before.owner, io.say);
  const status = outcomeStatus(outcomes, 0);
  const applied = { ...output, outcomes };
  if (status !== EXIT_FAILED) {
    return done({ status, result: { ...applied, outcome: 'changed' } });
  }
  const message = output.fileChanged
    ? `GitHub refused the change. ${file} already has the wanted value, and "octoform apply" tries again.`
    : 'GitHub refused the change, and no file was written.';
  complain(printable(message));
  return done({
    status,
    result: { ...applied, outcome: 'failed' },
    error: { code: 'github.error', message },
  });
}

/** Ask before writing a file when nothing changes on GitHub. */
async function confirmWrite(options: EditOptions, io: Io): Promise<string | undefined> {
  if (options.yes) return undefined;
  const answer = await confirm('Write the file?', io.asks);
  if (answer === 'yes') return undefined;
  const line = abortMessage(answer);
  io.say(line);
  return line;
}
