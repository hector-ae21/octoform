/** Types of the configuration editor in `config/edit`. */

import type { Octokit } from '@octokit/rest';
import type { YAMLMap, YAMLSeq } from 'yaml';
import type { OwnerScope } from './config.js';
import type { EditOutput, ErrorCode, Problem } from './output.js';
import type { Change, RepoState } from './repository.js';
import type { ValueShape } from './shape.js';

/** What names the entries of a list, and how two spellings of a name compare. */
export interface EntryIdentity {
  /** The field of an entry that holds its name. */
  readonly field: string;
  /** What names one entry, or `undefined` when it has no name. */
  readonly written: (entry: Readonly<Record<string, unknown>>) => unknown;
  /** The form two spellings of what `written` returns share. */
  readonly same: (written: string) => string;
  /** The form a name given in a key shares with the entry it names. */
  readonly named: (name: string) => string;
  /** Whether an entry can be created from a name given in a key. */
  readonly creates: (name: string) => boolean;
}

/** One concrete step of a path through a configuration document. */
export type EditStep =
  /** A key of a mapping. `foldsCase` compares it without case. */
  | { readonly kind: 'key'; readonly name: string; readonly foldsCase?: boolean }
  /** An entry of a list, named by its identity field. */
  | { readonly kind: 'entry'; readonly name: string; readonly identity: EntryIdentity };

/** A single value of a scalar list. */
export type ListItem = string | number | boolean;

/** What to do at the end of a path. */
export type EditOperation =
  | { readonly op: 'set'; readonly value: unknown }
  | { readonly op: 'add'; readonly value: ListItem }
  | { readonly op: 'remove'; readonly value: ListItem }
  | { readonly op: 'unset' };

/** Why an edit was not made. */
export type RefusalReason =
  | 'parse-error'
  | 'several-documents'
  | 'anchor'
  | 'alias'
  | 'merge-key'
  | 'not-a-collection'
  | 'ambiguous'
  | 'name-mismatch'
  | 'unsupported-value'
  | 'unsupported-layout'
  | 'unsafe'
  | 'shared'
  | 'unknown-owner';

/** An edit that was not made. */
export interface EditRefusal {
  readonly reason: RefusalReason;
  /** The line of the file the reason is at, counted from 1, when there is one. */
  readonly line?: number;
  /** What is wrong, with values from outside marked for printing. */
  readonly detail: string;
}

/** The new text of a file, or why there is none. */
export type TextEditResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly refusal: EditRefusal };

/** A key of the configuration, resolved against its shape. */
export interface EditKey {
  /** The key as it was written. */
  readonly text: string;
  /** The repository whose entry holds the key; absent for an `organization` key. */
  readonly repository?: string;
  /** The path from the owner block to what the key addresses. */
  readonly steps: readonly EditStep[];
  /** How many leading steps lead to a name, which an emptied mapping does not remove. */
  readonly keep: number;
  /** The shape of what the key addresses. */
  readonly shape: ValueShape;
}

/** The file to edit for one key, and where in it. */
export interface EditTarget {
  /** Absolute path of the file. */
  readonly file: string;
  /** The path from the root of that file. */
  readonly steps: readonly EditStep[];
  /** How many leading steps an emptied mapping does not remove. */
  readonly keep: number;
  /**
   * A file read after this one that holds a list or an empty value on the way
   * to the key, which can hide what the edit writes.
   */
  readonly overriding?: string;
}

/** The target of an edit, or why there is none. */
export type LocateResult =
  | { readonly ok: true; readonly target: EditTarget }
  | { readonly ok: false; readonly refusal: EditRefusal & { readonly file?: string } };

/** What is known beside the two scopes when the effect of an edit is checked. */
export interface EffectContext {
  /** The repository as GitHub reports it, whose type applies when no entry declares one. */
  readonly repo?: RepoState;
  /** As {@link EditTarget.overriding}. */
  readonly overriding?: string;
}

/** The two loaded scopes an edit lies between, and what was asked. */
export interface EffectInput extends EffectContext {
  readonly before: OwnerScope;
  readonly after: OwnerScope;
  readonly key: EditKey;
  readonly edit: EditOperation;
  /** Further edits made together with it, to keys of the same repository or organization. */
  readonly also?: readonly KeyEdit[];
}

/** One line of a text before or after an edit. */
export interface LineChange {
  readonly kind: 'same' | 'removed' | 'added';
  readonly text: string;
}

/** What `edit` is asked to do. */
export interface EditRequest {
  readonly action: 'set' | 'unset';
  /** A key such as `features.issues`; of the organization when no repository is named. */
  readonly key: string;
  readonly repo?: string;
  /** What `set` writes. */
  readonly value?: unknown;
}

/** The words after `edit` that name a command of one kind of resource. */
export type EditCommandName =
  | 'team create'
  | 'team update'
  | 'team delete'
  | 'team add'
  | 'team remove'
  | 'role grant'
  | 'role revoke'
  | 'access grant'
  | 'access revoke'
  | 'property set'
  | 'property unset'
  | 'property define'
  | 'property delete'
  | 'ruleset create'
  | 'ruleset update';

/** An option of those commands, as it is typed without its dashes. */
export type EditOption =
  | 'repo'
  | 'team'
  | 'name'
  | 'description'
  | 'privacy'
  | 'parent'
  | 'user'
  | 'role'
  | 'permission'
  | 'property'
  | 'value'
  | 'ruleset'
  | 'from';

/** What the options of one of those commands say. */
export interface ResourceInput {
  readonly repo?: string;
  readonly team?: string;
  readonly name?: string;
  readonly description?: string;
  readonly privacy?: string;
  readonly parent?: string;
  readonly user?: string;
  readonly role?: string;
  readonly permission?: string;
  readonly property?: string;
  /** Each `--value`. */
  readonly values?: string[];
  readonly ruleset?: string;
  /** The content of the file of `--from`. */
  readonly from?: unknown;
}

/** One row of the table of commands. */
export interface EditCommand {
  readonly prepare: (input: ResourceInput) => PreparedEdit;
  /** Whether `--repo` names what is edited. */
  readonly repository: 'required' | 'optional' | 'none';
  readonly required: readonly EditOption[];
  /** Exactly one of these has to be given. */
  readonly either?: readonly EditOption[];
  /** At least one of these has to be given. */
  readonly any?: readonly EditOption[];
}

/** One key of the configuration and what to do there. */
export interface KeyEdit {
  readonly key: EditKey;
  readonly operation: EditOperation;
}

/** Why a command does not apply to what the configuration declares. */
export interface EditObjection {
  readonly code: ErrorCode;
  /** With values from outside marked for printing. */
  readonly message: string;
}

/** What a command stands for, against the configuration of one owner. */
export interface EditTranslation {
  /** Applied one after another, and judged together. */
  readonly edits: readonly KeyEdit[];
  /**
   * The edits that give the configuration pending changes are told apart with.
   * Without them, one in which the edited keys are not declared.
   */
  readonly baseline?: readonly KeyEdit[];
  readonly refuse?: (repo?: RepoState) => EditObjection | undefined;
  /** A change that has to be refused when the plan holds its creation. */
  readonly creation?: { readonly key: string; readonly message: string };
  /** Why GitHub, or what the edit would change there, does not allow it. */
  readonly guard?: (
    octokit: Octokit,
    owner: string,
    changes: readonly Change[],
  ) => Promise<EditObjection | undefined>;
  /** Something to say that does not stop the edit, with values from outside marked. */
  readonly note?: string;
}

/** A request whose options were checked. */
export interface PreparedEdit {
  readonly action: EditOutput['action'];
  /** The key the result is reported under. */
  readonly key: EditKey;
  /** @throws ConfigError when the configuration does not allow what was typed. */
  readonly translate: (scope: OwnerScope) => EditTranslation;
}

/** How `edit` asks and what it writes. */
export interface EditOptions {
  /** Write and apply without asking. Destructive changes still need their own. */
  readonly yes?: boolean;
  readonly allowDestructive?: boolean;
  /** Whether the configuration file is written. It is unless this is `false`. */
  readonly yamlSync?: boolean;
}

/** How one edit ended. */
export interface EditRunResult {
  readonly status: number;
  readonly result: EditOutput;
  readonly error?: Problem;
  readonly warning?: Problem;
}

/** Why an edit does not mean what it says. */
export type EffectProblem =
  /** A list written here would replace the one inherited from `from`. */
  | { readonly reason: 'hides-inherited'; readonly from: string }
  /** A file read later decides the value. */
  | { readonly reason: 'overridden'; readonly file: string }
  /** The resolved configuration does not hold what was asked. */
  | { readonly reason: 'not-applied' }
  /** Something other than the edited key would change. */
  | { readonly reason: 'changes-other'; readonly where: string };

/** How a document breaks lines, indents and quotes. */
export interface TextLayout {
  readonly eol: '\n' | '\r\n';
  /** Columns between a key and the keys under it. */
  readonly step: number;
  /** Columns between a key and the dashes of the list under it. */
  readonly listOffset: number;
  /** Columns between a dash and the keys of the mapping beside it. */
  readonly gap: number;
  /** Whether what is written inside a flow collection has to be JSON. */
  readonly json: boolean;
}

/** A replacement of `[start, end)` of a text; an insertion when the two are equal. */
export interface TextSplice {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** One collection a path goes through, and which of its items it takes. */
export interface WalkFrame {
  readonly node: YAMLMap | YAMLSeq;
  readonly index: number;
}

/** How far a path goes in a document. */
export interface WalkResult {
  readonly frames: readonly WalkFrame[];
  /** The node at the end of what is there: the target, or where it is missing from. */
  readonly node: unknown;
  /** The number of steps that are there. */
  readonly depth: number;
}

/** One file of a configuration as parsed data. */
export interface SourceFile {
  readonly path: string;
  readonly data: unknown;
}
