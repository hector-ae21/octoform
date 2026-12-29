/** Types for the offline `config validate` and `config migrate` commands. */

/** What migrating a configuration changes, and whether it was written. */
export interface Migration {
  /** The account the root `owner` named. */
  owner: string;
  written: boolean;
  /** Written outside a git working tree, so nothing was checked first. */
  unchecked: boolean;
  files: Array<{ path: string; shown: string; yaml: string }>;
}

/** Write control for {@link migrateConfig}. */
export interface MigrateOptions {
  /**
   * Write the migrated file back to disk in place, instead of only printing
   * it. Refused when the file has uncommitted changes in a git working tree, or
   * when git cannot check it.
   */
  write?: boolean;
}

/** The result of migrating one file's content. */
export interface MigratedConfig {
  /** The rewritten file content, ready to preview or write back. */
  yaml: string;
  /** The owner the file declared, now the key under `owners`. */
  owner: string;
}
