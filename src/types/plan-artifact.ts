/** Types for the saved plan artifact `plan --out` writes and `apply --plan` consumes. */

import type { PlanResult } from './plan.js';
import type { Change } from './repository.js';

/** The version of `octoform plan --out`'s file format, independent of the package version. */
export type PlanArtifactSchemaVersion = 1;

/** Everything one owner contributes to a saved plan. */
export interface PlanArtifactOwner {
  login: string;
  /** GitHub's numeric identity for this owner, re-checked before apply. */
  id: number;
  changes: Change[];
  blocked: Change[];
}

/**
 * A frozen plan: exactly what `apply --plan` is allowed to do, and the
 * evidence it checks before doing any of it.
 */
export interface PlanArtifact {
  schemaVersion: PlanArtifactSchemaVersion;
  /** The octoform version that produced this file. */
  octoformVersion: string;
  /** The authenticated login that produced this file. */
  actor: string;
  /** When the plan was observed. */
  observedAt: string;
  /** After this time, `apply --plan` refuses the file outright. */
  expiresAt: string;
  /** The `--config` path this plan was produced from. */
  configPath: string;
  /** Digest of the resolved configuration for exactly the owners below. */
  configDigest: string;
  /** Digest of every source file that contributed, by absolute path. */
  sourceDigests: Record<string, string>;
  owners: PlanArtifactOwner[];
}

/**
 * What the current run resolved about the identities a saved plan named.
 *
 * Gathered by whoever holds a GitHub client and handed to verification as
 * data, so that deciding whether a plan is still valid never depends on a
 * network call of its own.
 */
export interface PlanIdentity {
  /** The login the current token authenticates as, when it exposes one. */
  actor: string | undefined;
  /** GitHub's numeric identity for each owner the plan targets, by login. */
  ownerIds: ReadonlyMap<string, number>;
  /** The running octoform version; checked against the plan's when given. */
  octoformVersion?: string;
}

/** Why a saved plan was refused. One reason per distinct failure mode. */
export type PlanRejectionReason =
  | 'unsupported-schema-version'
  | 'octoform-version-mismatch'
  | 'expired'
  | 'actor-mismatch'
  | 'owner-identity-mismatch'
  | 'config-digest-mismatch'
  | 'source-digest-mismatch';

/** The result of checking a saved plan before applying it. */
export type PlanVerification =
  { valid: true } | { valid: false; reason: PlanRejectionReason; detail: string };

/** What `savePlan` plans and how long the file it writes holds. */
export interface SavePlanOptions {
  /** The declared owners to plan. All of them when absent or empty. */
  owners?: readonly string[];
  /** Plan one repository, by name or as `owner/name`. */
  repo?: string;
  /** Plan the repositories of one configured type. */
  type?: string;
  /** How long the file can be applied, in whole minutes. Defaults to 60. */
  expiryMinutes?: number;
  /** Repositories read at once. Defaults to the documented concurrency default. */
  concurrency?: number;
}

/** The plan of one owner, as a saved plan was built from it. */
export interface SavedPlanOwner {
  owner: string;
  plan: PlanResult;
}

/** What `savePlan` wrote, and what it was built from. */
export interface SavedPlan {
  artifact: PlanArtifact;
  /**
   * In the order the configuration declares them. A repository that could not
   * be read is in `plan.errors`, and the file holds no changes for it.
   */
  owners: SavedPlanOwner[];
}
