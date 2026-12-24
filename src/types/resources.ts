/** The contract a resource family satisfies, and what the engine hands it. */

import type { Octokit } from '@octokit/rest';
import type { UNREADABLE } from '../config/sentinels.js';
import type { AppliedChange } from './apply.js';
import type { OrganizationPolicy, PolicySet } from './config.js';
import type { PlanOptions } from './plan.js';
import type { Change, OwnerKind, RepoDetail, RepoState } from './repository.js';

/** What each scope hands to an adapter at every step. */
export interface ResourceScopes {
  repository: {
    policy: PolicySet;
    /** The repository as observed, without what the adapter observes itself. */
    target: RepoDetail;
    options: PlanOptions;
    read: { octokit: Octokit; owner: string; repo: RepoState };
    write: {
      octokit: Octokit;
      owner: string;
      /** The name the repository answers to now. */
      repo: string;
      /** Tell the run that the repository answers to another name from here on. */
      renamed: (name: string) => void;
    };
  };
  organization: {
    policy: OrganizationPolicy;
    target: { owner: string };
    options: { ownerKind: OwnerKind; actor?: string };
    read: { octokit: Octokit; owner: string };
    write: { octokit: Octokit; owner: string };
  };
}

/** Whether an adapter belongs to a repository or to an organization. */
export type ResourceScope = keyof ResourceScopes;

/**
 * A plan key, or a prefix of plan keys when it ends with `.`.
 */
export type KeyClaim = string;

/** What an adapter observed: every part is either its value or unreadable. */
export type Observation<Observed> = {
  [Part in keyof Observed]: Observed[Part] | typeof UNREADABLE;
};

/**
 * How an adapter reads what GitHub holds. Each part is named after the member
 * of the observed state that holds it.
 */
export interface ResourceObservation<S extends ResourceScope, Declared, Observed> {
  parts: ReadonlyArray<keyof Observed & string>;
  /** Called only when the policy declares something. */
  read(
    context: ResourceScopes[S]['read'],
    declared: Declared,
  ): Promise<Observation<Observed> | undefined>;
}

/** Everything a plan is computed from. */
export interface ResourcePlanInput<S extends ResourceScope, Declared, Observed> {
  declared: Declared;
  observed: Observation<Observed>;
  /** The account the changes belong to. */
  owner: string;
  target: ResourceScopes[S]['target'];
  options: ResourceScopes[S]['options'];
}

/**
 * A change as an adapter proposes it. The engine adds where it belongs, its
 * identity and its prerequisites.
 */
export interface ChangeProposal<Payload = unknown> {
  key: string;
  from: unknown;
  to: unknown;
  blocked?: string;
  warning?: string;
  payload?: Payload;
  /** Defaults to `create` when `from` is absent and `update` otherwise. */
  operation?: Change['operation'];
  /** Defaults to `normal`. */
  risk?: Change['risk'];
  /** Keys of changes in the same plan that this one cannot be applied before. */
  waitsFor?: readonly string[];
}

/** A change handed back to the adapter that proposed it. */
export type PlannedChange<Payload> = Change & { payload?: Payload };

/** What became of one change. */
export type ChangeOutcome = Pick<AppliedChange, 'id' | 'outcome' | 'error'>;

/** One reason a change cannot be attempted before another. */
export interface DependencyRule {
  /** Key, or key prefix, of the change that has to wait. */
  dependent: string;
  /** Key of the change it waits for. */
  requires: string;
  /** Why, phrased to be read as the blocked reason when the prerequisite fails. */
  because: string;
}

/** One resource family. */
export interface ResourceAdapter<
  S extends ResourceScope,
  Declared,
  Observed extends object,
  Payload,
> {
  id: string;
  scope: S;
  /** The plan keys that are this family's own. */
  keys: readonly KeyClaim[];
  /** The part of a policy the family reads, or nothing when the policy is silent. */
  declared(policy: ResourceScopes[S]['policy']): Declared | undefined;
  observe: ResourceObservation<S, Declared, Observed>;
  /** Pure: no request and no clock. */
  plan(input: ResourcePlanInput<S, Declared, Observed>): Array<ChangeProposal<Payload>>;
  /** Send the changes, answering with one outcome for each. */
  apply(
    context: ResourceScopes[S]['write'],
    changes: ReadonlyArray<PlannedChange<Payload>>,
  ): Promise<ChangeOutcome[]>;
  /** The order the family writes its changes in, when the plan's is not it. */
  sequence?(changes: ReadonlyArray<PlannedChange<Payload>>): Array<PlannedChange<Payload>>;
  /**
   * Send the changes of several repositories of one owner where they can share
   * a request, answering with one outcome for each. Runs before any repository
   * is applied, and is handed only changes that wait for nothing in their
   * repository and are waited for by nothing.
   */
  applyAcrossRepositories?(
    context: ResourceScopes['organization']['write'],
    changes: ReadonlyArray<PlannedChange<Payload>>,
  ): Promise<ChangeOutcome[]>;
  /** Ids of the families that have to finish first. */
  after: readonly string[];
  /** Which of its changes cannot be attempted when another one failed. */
  requires: readonly DependencyRule[];
}

/** An adapter with its declared, observed and payload types sealed inside. */
export interface RegisteredAdapter<S extends ResourceScope> {
  id: string;
  scope: S;
  keys: readonly KeyClaim[];
  after: readonly string[];
  requires: readonly DependencyRule[];
  /** Nothing when the policy is silent. */
  prepare(policy: ResourceScopes[S]['policy']): PreparedResource<S> | undefined;
  apply(context: ResourceScopes[S]['write'], changes: readonly Change[]): Promise<ChangeOutcome[]>;
  sequence?(changes: readonly Change[]): Change[];
  applyAcrossRepositories?(
    context: ResourceScopes['organization']['write'],
    changes: readonly Change[],
  ): Promise<ChangeOutcome[]>;
}

/** An adapter bound to what one policy declares for it. */
export interface PreparedResource<S extends ResourceScope> {
  /**
   * The parts that were read: an unreadable one is absent. Nothing when the
   * declaration left nothing to ask.
   */
  observe(context: ResourceScopes[S]['read']): Promise<Record<string, unknown> | undefined>;
  plan(
    held: object,
    owner: string,
    target: ResourceScopes[S]['target'],
    options: ResourceScopes[S]['options'],
  ): ChangeProposal[];
}

/**
 * The position of code that no adapter replaces yet. Whoever runs the engine
 * supplies what happens there.
 */
export interface ResourceSegment {
  segment: string;
}

/** One position in the order the resources of a scope are handled in. */
export type RegistryEntry<S extends ResourceScope> = RegisteredAdapter<S> | ResourceSegment;

/** The entries of each scope, in the order they are handled. */
export type RegistryEntries = {
  readonly [S in ResourceScope]: ReadonlyArray<RegistryEntry<S>>;
};

/** A checked and ordered set of entries. */
export interface ResourceRegistry {
  scopes: RegistryEntries;
  /** The dependency rules of every adapter. */
  requires: readonly DependencyRule[];
}

/** What a run of one repository or organization hands to a segment that writes. */
export interface ApplyRun {
  /** Every change of the run, in the order they are attempted. */
  changes: readonly Change[];
  /** The name the repository answers to now. */
  readonly repo: string;
  renamed(name: string): void;
  record(result: AppliedChange): void;
  /** Record a change as blocked, and say so, when a prerequisite of it failed. */
  stopped(change: Change): boolean;
}

/** What a plan is computed for. */
export interface PlanSubject<S extends ResourceScope> {
  owner: string;
  /** Absent when the changes belong to the owner itself. */
  repo?: string;
  policy: ResourceScopes[S]['policy'];
  target: ResourceScopes[S]['target'];
  /** The observed state the adapters' parts are members of. */
  held: object;
  options: ResourceScopes[S]['options'];
}

/** What an apply is made against and with. */
export interface ApplySubject<S extends ResourceScope> {
  /** The repository's name, absent for an organization. */
  repo?: string;
  /** Build what an adapter writes with, from the run as it stands. */
  write(run: ApplyRun): ResourceScopes[S]['write'];
}

/** What each segment does in a read, answering with the parts it read, if any. */
export type ReadSegments = Readonly<Record<string, () => Promise<object | undefined>>>;

/** What each segment does in a plan. */
export type PlanSegments = Readonly<
  Record<string, () => Array<ChangeProposal & { repo?: string }>>
>;

/** What each segment does in an apply. */
export type ApplySegments = Readonly<Record<string, (run: ApplyRun) => Promise<void>>>;
