/** The contract a resource family satisfies, and what the engine hands it. */

import type { Octokit } from '@octokit/rest';
import type { UNREADABLE } from '../config/sentinels.js';
import type { AppliedChange } from './apply.js';
import type { AdoptedPolicies, Adoption, AdoptionContexts } from './init.js';
import type { OrganizationPolicy, PolicySet, CodeScanningLanguage } from './config.js';
import type { BlockedCode, BlockedState, OnReadError, Warned, WarnedState } from './diagnostics.js';
import type { PlanOptions } from './plan.js';
import type {
  Change,
  OwnerKind,
  RepoDetail,
  RepoState,
  Risk,
  BypassReviewer,
} from './repository.js';

/**
 * The account a run is authenticated as, asked about when an adapter has to
 * know. Each answer is nothing when it could not be read.
 */
export interface RunningAccount {
  /** Its login, nothing when the token has no user behind it. */
  login(): Promise<string | undefined>;
  /** Whether it owns an organization. */
  isOwner(org: string, onError?: OnReadError): Promise<boolean | undefined>;
  /** Whether it is an active member of a team, child teams included. */
  isMember(org: string, slug: string, onError?: OnReadError): Promise<boolean | undefined>;
}

/** What each scope hands to an adapter at every step. */
export interface ResourceScopes {
  repository: {
    policy: PolicySet;
    /** The repository as observed, without what the adapter observes itself. */
    target: RepoDetail;
    options: PlanOptions;
    read: {
      octokit: Octokit;
      owner: string;
      repo: RepoState;
      account?: RunningAccount;
      /** What was read already and stands in for asking again. */
      known?: AlreadyRead;
      /** Told why a read made for a key, or key prefix, failed. */
      failed?: (claim: KeyClaim, failure: unknown) => void;
    };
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
    read: {
      octokit: Octokit;
      owner: string;
      account?: RunningAccount;
      /** What was read already and stands in for asking again. */
      known?: AlreadyRead;
      /** The parts the families before this one have read. */
      earlier?: Readonly<Record<string, unknown>>;
      /** Told why a read made for a key, or key prefix, failed. */
      failed?: (claim: KeyClaim, failure: unknown) => void;
    };
    write: { octokit: Octokit; owner: string };
  };
}

/**
 * What a run that only reads has already been answered, so that it is not asked
 * for twice. A run that writes gives none, and reads everything where it is
 * compared.
 */
export interface AlreadyRead {
  /** The body of `GET /orgs/{org}`. */
  organization?: Readonly<Record<string, unknown>>;
  /** The custom property values of the repository, from the organization's listing. */
  propertyValues?: Record<string, string | string[]>;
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
export type ChangeProposal<Payload = unknown> = ProposalValues &
  ProposalDetails<Payload> &
  BlockedState &
  WarnedState;

/** Everything of a proposal but its key and values. */
export type ProposalExtras<Payload = unknown> = ProposalDetails<Payload> &
  BlockedState &
  WarnedState;

/** Which setting a proposal changes, and from what to what. */
export interface ProposalValues {
  key: string;
  from: unknown;
  to: unknown;
}

/** What a proposal says about how it is applied. */
export interface ProposalDetails<Payload = unknown> {
  payload?: Payload;
  /** The environment variable whose value the change sends. */
  valueFrom?: string;
  /** Defaults to `create` when `from` is absent and `update` otherwise. */
  operation?: Change['operation'];
  /** Defaults to `normal`. */
  risk?: Change['risk'];
  /** Keys of changes in the same plan that this one cannot be applied before. */
  waitsFor?: readonly string[];
  /**
   * Keys, or key prefixes ending with a dot, of the same target. This change
   * waits for every planned change under one of them, and is blocked when one of
   * those is.
   */
  guardedBy?: readonly string[];
  /**
   * The change is of what something holds and protects nothing, so publishing
   * the repository does not wait for it.
   */
  protectsNothing?: boolean;
}

/** A change handed back to the adapter that proposed it. */
export type PlannedChange<Payload> = Change & { payload?: Payload };

/** What became of one change. */
export type ChangeOutcome = Pick<AppliedChange, 'id'> &
  (
    | { outcome: 'applied' | 'failed'; error?: string }
    | { outcome: 'blocked'; error: string; blockedCode: BlockedCode }
  );

/** An outcome still to be given the id of its change. */
export type UnattributedOutcome = ChangeOutcome extends infer Outcome
  ? Outcome extends unknown
    ? Omit<Outcome, 'id'>
    : never
  : never;

/** One reason a change cannot be attempted before another. */
export interface DependencyRule {
  /** Key, or key prefix, of the change that has to wait. */
  dependent: string;
  /** Key of the change it waits for. */
  requires: string;
  /** Why, phrased to be read as the blocked reason when the prerequisite fails. */
  because: string;
  /**
   * For a rule about an organization change, whether the dependent change has
   * to wait for this one. It always does when this is absent.
   */
  applies?: (required: Change) => boolean;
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
  /**
   * The inverse of the family's reading: what has to be declared for its plan
   * to be empty. It only reads, and reports what it cannot read or express as
   * omitted. It never declares a removal or an authoritative list.
   */
  adopt?(context: AdoptionContexts[S]): Promise<Adoption<AdoptedPolicies[S]>>;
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
  adopt?(context: AdoptionContexts[S]): Promise<Adoption<AdoptedPolicies[S]>>;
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

/** The families of each scope, in the order they are handled. */
export type RegistryEntries = {
  readonly [S in ResourceScope]: ReadonlyArray<RegisteredAdapter<S>>;
};

/** A checked and ordered set of families. */
export interface ResourceRegistry {
  scopes: RegistryEntries;
  /** The dependency rules of every adapter. */
  requires: readonly DependencyRule[];
}

/** What a write needs to know about the run it belongs to. */
export interface ApplyRun {
  /** The name the repository answers to now. */
  readonly repo: string;
  renamed(name: string): void;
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
  /** Ids of changes outside this run that were not applied. */
  failed?: ReadonlySet<string>;
  /** Build what an adapter writes with, from the run as it stands. */
  write(run: ApplyRun): ResourceScopes[S]['write'];
}

/** One family of entries that are replaced because they cannot be updated. */
export interface ReplaceableFamily<Body> {
  /** The route of the collection. */
  path: string;
  /** The name of the parameter that holds an entry's id. */
  idName: string;
  /** What the entries are called in a message. */
  named: string;
  /** The risk of adding or replacing one. */
  risk: Risk;
  /** What is kept of a listed entry. */
  listed: (raw: unknown) => Body;
  /** What no two entries share. */
  identity: (body: Body) => string;
  /** Whether a stored entry already is as wanted. */
  same: (wanted: Body, held: Body) => boolean;
  describe: (body: Body) => string;
  warning?: (next: Body, previous?: Body) => Warned | undefined;
}

/** One declared entry of a {@link ReplaceableFamily}. */
export interface ReplaceableWanted<Body> {
  /** The plan key. */
  key: string;
  identity: string;
  absent: boolean;
  /** The body to create, given what is stored under the identity. */
  body: (held?: Body) => Body;
}

/** What a change of an entry that cannot be updated carries. */
export type ReplacementPayload<Body> =
  | { op: 'remove'; id: number }
  | { op: 'create'; next: Body }
  | { op: 'replace'; id: number; next: Body; previous: Body };

/** The members a Pages request can send. */
export interface PagesBody {
  build_type?: 'legacy' | 'workflow';
  source?: { branch: string; path: string };
  cname?: string | null;
  https_enforced?: boolean;
}

/** What a change of a Pages site carries. */
export type PagesPayload =
  { kind: 'remove' } | { kind: 'create' | 'source' | 'domain' | 'https'; body: PagesBody };

/** The members a request to the code scanning default setup can send. */
export interface CodeScanningBody {
  state?: 'configured' | 'not-configured';
  languages?: CodeScanningLanguage[];
  query_suite?: 'default' | 'extended';
  threat_model?: 'remote' | 'remote_and_local';
  runner_type?: 'standard' | 'labeled';
  runner_label?: string | null;
}

/** The members a request to set the Dependabot runner sends. */
export interface DependabotRunnerBody {
  runner_type: 'standard' | 'labeled';
  runner_labels?: string[];
  runner_group?: string | null;
}

/** The members a request to the AI scan settings can send. */
export interface AiScanBody {
  pr_scan?: 'enabled' | 'disabled';
  repository_scan?: 'enabled' | 'disabled';
  scheduled_repository_scan?: 'enabled' | 'disabled';
}

/** What a settings change carries besides the value it sets. */
export interface SettingsPayload {
  /** The node identity a mutation is addressed to. */
  repositoryId?: string;
  /** Settings that have to travel with this one, by plan key. */
  requires?: Record<string, unknown>;
  /** The part of the default setup request this option is. */
  codeScanning?: CodeScanningBody;
  dependabotRunner?: DependabotRunnerBody;
  /** The part of the AI scan request this scan is. */
  aiScan?: AiScanBody;
  reviewers?: BypassReviewer[];
}

/** Where a change to the security settings of an organization is written. */
export type OrganizationSecurityPayload =
  | { kind: 'create'; body: Record<string, unknown> }
  | { kind: 'update'; id: number; body: Record<string, unknown> }
  | { kind: 'default'; id?: number; name: string; for: string }
  | { kind: 'attach'; id?: number; name: string; attach: number[]; detach: number[] }
  | { kind: 'delete'; id: number }
  | { kind: 'immutable'; enforced: 'all' | 'none' | 'selected' }
  | { kind: 'immutableRepositories'; ids: number[] }
  | { kind: 'pattern'; token: string; custom: boolean; setting: string }
  | { kind: 'aiScan'; body: AiScanBody };
