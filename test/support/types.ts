/** Types the test support modules and their users share. */

import type {
  ApplySavedPlanOptions,
  ApplySavedPlanResult,
  SavePlanOptions,
  SavedPlan,
} from '../../src/types/index.js';
import type { FakeRequest } from './fake-github.js';

/** The size of a simulated estate. */
export interface Scale {
  /** Organizations the configuration declares. */
  accounts: number;
  /** Repositories in all of them together, spread evenly. */
  repositories: number;
}

/** One thing the current contract no longer keeps. */
export interface ContractFinding {
  /** `<source>#<place>`, which an accepted entry repeats. */
  path: string;
  message: string;
}

/** A reported change that is meant, and why. */
export interface AcceptedChange {
  path: string;
  reason: string;
}

/** A JSON Schema document, or a part of one. */
export type Schema = Record<string, unknown>;

/**
 * Who depends on a schema: whoever writes documents for octoform to read, or
 * whoever reads the documents octoform writes.
 */
export type SchemaDirection = 'writer' | 'reader';

/** One kind of value a schema allows. */
export interface SchemaBranch {
  kind: 'any' | 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  node: Schema;
  /** Where the branch is declared: a definition, then the way down from it. */
  place: string;
  /** The values allowed, absent when every value of the kind is. */
  values?: unknown[];
  /** Whether a reader has to expect values it has not seen. */
  open?: boolean;
  minimum?: number;
  maximum?: number;
}

/** A command-line option as the contract records it. */
export interface RecordedOption {
  id: string;
  /** The option and its aliases. */
  names: string[];
  takesValue: boolean;
  /** The values it accepts, when they are listed. */
  values?: string[];
  default?: string;
}

/** The closed set of values a command accepts for an option, as recorded. */
export interface RecordedChoice {
  values: string[];
  default?: string;
}

/** A command as the contract records it. */
export interface RecordedCommand {
  path: string;
  mode: string;
  options: string[];
  /** What every form of the usage line demands, options and positional values. */
  required: string[];
  requires: Record<string, string>;
  forms: Record<string, string[]>;
  choices: Record<string, RecordedChoice>;
  classicScopes: string[];
  mutationClassicScopes: string[];
}

/** The command line as the contract records it. */
export interface RecordedCli {
  executable: string;
  commands: RecordedCommand[];
  options: RecordedOption[];
  credentials: string[];
  exitCodes: Array<{ code: number; meaning: string }>;
}

/** One parameter of a recorded call signature. */
export interface RecordedParameter {
  name: string;
  type: string;
  optional: boolean;
}

/** A recorded call signature. */
export interface RecordedCall {
  typeParameters?: string[];
  parameters: RecordedParameter[];
  returns: string;
}

/** A recorded member of an interface, class or object type. */
export interface RecordedMember {
  name: string;
  optional: boolean;
  type?: string;
  calls?: RecordedCall[];
}

/** What a caller of one export depends on. */
export interface RecordedSignature {
  typeParameters?: string[];
  type?: string;
  extends?: string[];
  members?: RecordedMember[];
  calls?: RecordedCall[];
}

/** One export of the library. */
export interface RecordedExport {
  name: string;
  kind: 'class' | 'function' | 'interface' | 'type' | 'variable';
  signature: RecordedSignature;
}

/** The codes of each list, by the name of the list. */
export type RecordedCodes = Record<string, string[]>;

/** One call of the library made by `run-library.js`. */
export type LibraryCall =
  | { name: 'savePlan'; options: SavePlanOptions }
  | {
      name: 'applySavedPlan';
      options: Omit<ApplySavedPlanOptions, 'io'>;
      /** Give the call an `io`, and collect what it is told. */
      listen: boolean;
    };

/** What a library call returned or threw, and what it said to its `io`. */
export interface LibraryOutcome {
  saved?: SavedPlan;
  applied?: ApplySavedPlanResult;
  thrown?: { message: string; code?: string };
  said: string[];
}

/** A library call as seen from outside its process. */
export interface LibraryRun extends LibraryOutcome {
  /** The requests that would have changed something. */
  writes: FakeRequest[];
  stdout: string;
  stderr: string;
}
