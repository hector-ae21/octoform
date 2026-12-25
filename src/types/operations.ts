/** Types for the operations of `octoform ops`, which act once on one named target. */

import type { Problem } from './output.js';

/** How an operation was invoked. */
export interface OperationOptions {
  /** Skip the confirmation, for a run nobody is watching. */
  yes?: boolean;
}

/** How a workflow dispatch was invoked. */
export interface DispatchOptions extends OperationOptions {
  /** The branch or tag to run on. The default branch when absent. */
  ref?: string;
  /** Values for the inputs the workflow declares, by name. */
  inputs?: Record<string, string>;
}

/** How a workflow run is run again. */
export interface RerunOptions extends OperationOptions {
  /** Only the failed jobs and the ones that depend on them. */
  failed?: boolean;
}

/** An operation that ends without having done what it was asked. */
export interface StoppedOperation {
  status: number;
  outcome: 'declined' | 'refused' | 'failed';
  error: Problem;
}

/** A repository that may be operated on, as GitHub spells it. */
export interface OperationRepository {
  name: string;
  defaultBranch: string;
}
