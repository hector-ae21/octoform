/** Types describing what `audit` reports. */

import type { ErrorCode, Problem } from './output.js';
import type { OwnerKind, RepoState } from './repository.js';

/** What auditing one owner found, and what it could not check. */
export interface AuditResult {
  kind: OwnerKind;
  /** The repositories looked at. */
  considered: RepoState[];
  /** Names of the repositories the configuration leaves out. */
  excluded: string[];
  plan?: string;
  organizationRulesets: boolean | null;
  /** Things to know before reading the findings. */
  notes: Problem[];
  findings: Finding[];
  /** Whether a type had to be checked and the recorded ones could not be read. */
  unchecked: boolean;
  /** Archived repositories, which nothing is asked of. */
  skipped: string[];
}

/** One deviation from a declared audit expectation. */
export interface Finding {
  code: ErrorCode;
  repo: string;
  issue: string;
}
