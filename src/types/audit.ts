/** Types describing what `audit` reports. */

/** What auditing one owner found, and what it could not check. */
export interface AuditResult {
  findings: Finding[];
  /** Whether a type had to be checked and the recorded ones could not be read. */
  unchecked: boolean;
  /** Archived repositories, which nothing is asked of. */
  skipped: string[];
}

/** One deviation from a declared audit expectation. */
export interface Finding {
  repo: string;
  issue: string;
}
