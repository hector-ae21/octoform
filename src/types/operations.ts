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

/** Where an operation looks: the organization itself, or one of its repositories. */
export interface CollectionOptions {
  /** The repository. The organization when absent. */
  repo?: string;
}

/** How the removal of a runner was invoked. */
export interface RunnerRemovalOptions extends OperationOptions, CollectionOptions {
  /** Authorize the removal beside `yes`, and ask y/N in place of the owner login. */
  allowDestructive?: boolean;
}

/** How a redelivery was invoked. */
export interface RedeliveryOptions extends OperationOptions, CollectionOptions {}

/** The kinds of user a limit on interactions can leave able to interact. */
export type InteractionGroup = 'existing_users' | 'contributors_only' | 'collaborators_only';

/** How long a limit on interactions lasts. */
export type InteractionDuration =
  'one_day' | 'three_days' | 'one_week' | 'one_month' | 'six_months';

/** The limit on interactions that was asked for. */
export interface InteractionRequest {
  limit: InteractionGroup;
  duration: InteractionDuration;
}

/** How a change to the limit on interactions was invoked. */
export interface InteractionOptions extends OperationOptions, CollectionOptions {}

/** The collection an operation acts on, ready to be asked for. */
export interface OperationCollection {
  /** The repository as GitHub spells it, unless this is the organization. */
  repository?: string;
  /** The id of that repository. */
  id?: number;
  /** Whether that repository is archived. */
  archived?: boolean;
  /** The visibility of that repository, when GitHub says it. */
  visibility?: string;
  /** The route every request on the collection starts with. */
  path: '/repos/{owner}/{repo}' | '/orgs/{org}';
  params: Record<string, string>;
  /** The owner or `owner/repo`, as GitHub spells it. */
  place: string;
}

/** What makes a write one that needs more than a plain yes. */
export interface DestructiveQuestion {
  /** What it takes to undo the write, as a sentence. */
  consequence: string;
  /** The owner login to type unless the write was authorized. */
  owner: string;
  authorized: boolean;
}

/** An operation that ends without having done what it was asked. */
export interface StoppedOperation {
  status: number;
  outcome: 'declined' | 'refused' | 'failed';
  error: Problem;
}

/** A repository that may be operated on, as GitHub spells it. */
export interface OperationRepository {
  id: number;
  name: string;
  archived: boolean;
  defaultBranch: string;
  visibility?: string;
}
