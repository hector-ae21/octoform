/**
 * The configuration model: what an author may write in a YAML file, and what
 * `loadConfig` normalizes it into.
 *
 * Everything specific to a particular organization lives in a YAML file, never
 * here. This module knows that a policy exists and how it is resolved; it does
 * not know that "moodle-plugin" or "npm-package" mean anything.
 */

/**
 * A managed setting is tri-state:
 *
 *   true       enforce it on
 *   false      enforce it off
 *   undefined  not managed at all, leave whatever the repository has
 *
 * `null` is accepted as an explicit "stop managing this", which is how a
 * repository-level entry cancels a policy it would otherwise inherit from its
 * type or from the defaults. Both collapse to `undefined` once resolved.
 */
export type Managed<T> = T | null | undefined;

/** A tri-state Boolean policy value. */
export type Toggle = Managed<boolean>;

/** Desired state for repository feature switches. */
export interface FeaturePolicy {
  issues?: Toggle;
  wiki?: Toggle;
  projects?: Toggle;
  discussions?: Toggle;
  /** Whether the repository shows a sponsor button. */
  sponsorships?: Toggle;
  /**
   * Whether pull requests can be opened at all. Turning this off does not
   * remove the ones that already exist.
   */
  pull_requests?: Toggle;
}

/**
 * Who may open an issue or a pull request on the repository.
 *
 * `COLLABORATORS_ONLY` still leaves the feature enabled and its history
 * readable; it narrows who can add to it. Turning the feature off entirely is
 * a different setting.
 */
export type CreationPolicy = 'ALL' | 'COLLABORATORS_ONLY';

/**
 * Where the title of a squash merge commit comes from by default.
 *
 * `PR_TITLE` always uses the pull request's title; `COMMIT_OR_PR_TITLE` uses
 * the single commit's title when there is exactly one, and the pull request's
 * title otherwise.
 */
export type SquashCommitTitle = 'PR_TITLE' | 'COMMIT_OR_PR_TITLE';

/** Where the body of a squash merge commit comes from by default. */
export type SquashCommitMessage = 'PR_BODY' | 'COMMIT_MESSAGES' | 'BLANK';

/**
 * Where the title of a merge commit comes from by default. `MERGE_MESSAGE` is
 * GitHub's own "Merge pull request #123 from branch" wording.
 */
export type MergeCommitTitle = 'PR_TITLE' | 'MERGE_MESSAGE';

/** Where the body of a merge commit comes from by default. */
export type MergeCommitMessage = 'PR_BODY' | 'PR_TITLE' | 'BLANK';

/**
 * Desired state for pull-request merge behavior.
 *
 * Each message default is named after the `allow_` switch it belongs to, since
 * squash merges and merge commits carry their own independent pair. GitHub
 * refuses a request that sets a message default without also stating the
 * matching title, so declaring one without the other is reported rather than
 * sent — see `planScalars`.
 */
export interface MergePolicy {
  allow_squash?: Toggle;
  allow_merge_commit?: Toggle;
  allow_rebase?: Toggle;
  allow_auto_merge?: Toggle;
  allow_update_branch?: Toggle;
  delete_branch_on_merge?: Toggle;
  squash_title?: Managed<SquashCommitTitle>;
  squash_message?: Managed<SquashCommitMessage>;
  merge_commit_title?: Managed<MergeCommitTitle>;
  merge_commit_message?: Managed<MergeCommitMessage>;
}

/** Desired state for repository security features. */
export interface SecurityPolicy {
  vulnerability_alerts?: Toggle;
  automated_security_fixes?: Toggle;
  private_vulnerability_reporting?: Toggle;
  secret_scanning?: Toggle;
  secret_scanning_push_protection?: Toggle;
  code_scanning_default_setup?: Toggle;
  /**
   * Whether published releases and their assets become immutable. An owner can
   * enforce this across its repositories, in which case a repository cannot
   * turn it off and octoform reports that instead of attempting it.
   */
  immutable_releases?: Toggle;
  /** Options of the default setup, which has to be on. */
  code_scanning?: CodeScanningPolicy;
  /** Where Dependabot runs. */
  dependabot_runner?: DependabotRunnerPolicy;
  /** The AI scans of code scanning, each managed on its own. */
  ai_scan?: AiScanPolicy;
  /** Not to be declared together with `advanced_security`. */
  code_security?: Toggle;
  /** Not to be declared together with `code_security`. */
  advanced_security?: Toggle;
  secret_scanning_non_provider_patterns?: Toggle;
  secret_scanning_ai_detection?: Toggle;
  secret_scanning_delegated_alert_dismissal?: Toggle;
  secret_scanning_delegated_bypass?: Toggle;
  /** The complete list, which needs the delegated bypass on. */
  secret_scanning_bypass_reviewers?: Managed<BypassReviewerPolicy[]>;
}

/** A language the default setup of code scanning analyzes. */
export type CodeScanningLanguage =
  | 'actions'
  | 'c-cpp'
  | 'csharp'
  | 'go'
  | 'java-kotlin'
  | 'javascript-typescript'
  | 'python'
  | 'ruby'
  | 'swift';

/** Where the default setup of code scanning runs. */
export interface CodeScanningRunnerPolicy {
  type: 'standard' | 'labeled';
  /** Needed by `labeled`, and only by it. */
  label?: string;
}

/** Options of the code scanning default setup. */
export interface CodeScanningPolicy {
  /** The complete set, never empty. */
  languages?: CodeScanningLanguage[];
  query_suite?: 'default' | 'extended';
  threat_model?: 'remote' | 'remote_and_local';
  runner?: CodeScanningRunnerPolicy;
}

/** Where Dependabot runs. Labeled runners need a private or internal repository with Actions. */
export interface DependabotRunnerPolicy {
  type: 'standard' | 'labeled';
  /** Needed by `labeled`, and only by it. */
  label?: string;
  /** Taken only by `labeled`. Left out, there is no group. */
  group?: string;
}

/** The AI scans of a repository. */
export interface AiScanPolicy {
  /** The scan of pull requests. */
  pull_requests?: Toggle;
  /** The full scan of the repository. */
  repository?: Toggle;
  /** The weekly scan of the default branch, which needs `repository` and uses AI credits. */
  scheduled?: Toggle;
}

/** The AI scans an organization allows its repositories. */
export interface OrganizationAiScanPolicy {
  /** The scan of pull requests. */
  pull_requests?: Toggle;
  /** The full scan of a repository. */
  repository?: Toggle;
}

/** A team or an organization role that reviews requests to bypass push protection. */
export interface BypassReviewerPolicy {
  /** The slug of a team. */
  team?: string;
  /** The name of an organization role. */
  role?: string;
  /** `always` when left out. */
  mode?: 'always' | 'exempt';
}

/**
 * A visibility a repository can be set to.
 *
 * `internal` is deliberately absent. GitHub reports it on a repository but its
 * update endpoint does not accept it, so octoform can observe an internal
 * repository and never restore one — a policy that could name it would be
 * offering a door that only opens one way.
 */
export type RepositoryVisibility = 'public' | 'private';

/** Desired state for repository metadata and access settings. */
export interface RepoPolicy {
  description?: Managed<string>;
  homepage?: Managed<string>;
  topics?: Managed<string[]>;
  allow_forking?: Toggle;
  web_commit_signoff_required?: Toggle;
  issue_creation?: Managed<CreationPolicy>;
  pull_request_creation?: Managed<CreationPolicy>;
  visibility?: Managed<RepositoryVisibility>;
  /**
   * Whether the repository is archived. Archiving is reversible, but while it
   * lasts GitHub refuses every write, so it is applied after everything else
   * and only when everything else succeeded.
   */
  archived?: Toggle;
  /** Whether the repository can be used as a template for new ones. */
  template?: Toggle;
  /**
   * Desired name of the repository, renamed only from one of
   * {@link RepoPolicy.rename_from}.
   *
   * Repositories are declared under `repos.<name>`, so a rename outlives the
   * entry that asked for it: once it happens, that entry no longer matches
   * anything. The plan says so before it happens rather than leaving it to be
   * discovered on the next run.
   */
  name?: Managed<string>;
  /** Rename to `name` only when the repository currently has one of these. */
  rename_from?: Managed<string[]>;
}

/** Desired default-branch name and guarded rename sources. */
export interface DefaultBranchPolicy {
  /** Desired name of the default branch. */
  name?: Managed<string>;
  /** Rename the default branch to `name` only when it currently has one of these. */
  rename_from?: Managed<string[]>;
}

/**
 * How strictly a ruleset is applied. `evaluate` reports what would have been
 * blocked without blocking it, and GitHub offers it only on some plans.
 */
export type RulesetEnforcement = 'active' | 'evaluate' | 'disabled';

/** Which refs a ruleset governs. */
export type RulesetTarget = 'branch' | 'tag' | 'push';

/** How a pattern rule compares the text it is given. */
export type PatternOperator = 'starts_with' | 'ends_with' | 'contains' | 'regex';

/** A rule matching some piece of commit or ref text against a pattern. */
export interface PatternRule {
  operator: PatternOperator;
  pattern: string;
  /** Match everything the pattern does not, instead of what it does. */
  negate?: boolean;
  /** Shown by GitHub when the rule rejects a push. */
  name?: string;
}

/** How much of a code scanning tool's output blocks a merge. */
export interface CodeScanningRule {
  tool: string;
  alerts_threshold: 'none' | 'errors' | 'errors_and_warnings' | 'all';
  security_alerts_threshold: 'none' | 'critical' | 'high_or_higher' | 'medium_or_higher' | 'all';
}

/** Desired merge queue behavior, when a ruleset requires one. */
export interface MergeQueueRule {
  merge_method?: 'MERGE' | 'SQUASH' | 'REBASE';
  grouping_strategy?: 'ALLGREEN' | 'HEADGREEN';
  max_entries_to_build?: MergeQueueEntries;
  max_entries_to_merge?: MergeQueueEntries;
  min_entries_to_merge?: MergeQueueEntries;
  min_entries_to_merge_wait_minutes?: MergeQueueWaitMinutes;
  check_response_timeout_minutes?: CheckTimeoutMinutes;
}

/**
 * Every rule a repository ruleset can carry, flattened.
 *
 * GitHub models these as a list of tagged objects, several of which exist only
 * to hold one value. Flattening them is what lets a ruleset be read top to
 * bottom, and what lets a policy say `block_force_push: false` — GitHub has no
 * "off" for a rule, only its absence, so the two spellings have to be
 * translated somewhere and this is the boundary that does it.
 *
 * Every key is optional and only a declared one is compared or sent. A rule
 * octoform never modeled, or one the policy simply did not mention, survives
 * an update untouched.
 */
export interface RuleSettings {
  /** Require a pull request. The keys below configure it and imply it. */
  require_pull_request?: boolean;
  required_approvals?: RulesetApprovals;
  dismiss_stale_reviews?: boolean;
  require_code_owner_review?: boolean;
  require_last_push_approval?: boolean;
  require_thread_resolution?: boolean;
  allowed_merge_methods?: Array<'merge' | 'squash' | 'rebase'>;

  required_checks?: string[];
  strict_required_checks?: boolean;
  /** Let a branch be created without the required checks having run. */
  checks_not_enforced_on_create?: boolean;

  required_deployments?: string[];

  /** Refuse creating a matching ref. */
  block_creation?: boolean;
  /** Refuse updating a matching ref. */
  block_update?: boolean;
  /** Allow an otherwise blocked update when it is a fetch and merge. */
  allow_fetch_and_merge?: boolean;
  block_deletion?: boolean;
  block_force_push?: boolean;
  require_linear_history?: boolean;
  require_signatures?: boolean;

  merge_queue?: MergeQueueRule;
  required_code_scanning?: CodeScanningRule[];
  require_license_compliance_scanning?: boolean;
  copilot_code_review?: { review_draft_pull_requests?: boolean; review_on_push?: boolean };

  commit_message_pattern?: PatternRule;
  commit_author_email_pattern?: PatternRule;
  committer_email_pattern?: PatternRule;
  branch_name_pattern?: PatternRule;
  tag_name_pattern?: PatternRule;

  restricted_file_paths?: string[];
  restricted_file_extensions?: string[];
  max_file_size?: FileSizeMegabytes;
  max_file_path_length?: FilePathLength;

  required_workflows?: WorkflowRequirement[];
  /** Let a branch be created without the required workflows having run. */
  workflows_not_enforced_on_create?: boolean;
}

/**
 * A workflow that has to pass before a change reaches a targeted ref.
 *
 * GitHub identifies the workflow's repository by numeric id, not by name, so
 * `repository` is resolved before the rule can be sent, and `repository_id` is
 * the form the rule comes back in. A policy normally writes the name; writing
 * the number instead is allowed and skips the lookup, which is the only way to
 * name a repository the token cannot read.
 */
export interface WorkflowRequirement {
  /** Path to the workflow file from the root of its repository. */
  path: string;
  /** `owner/name` of the repository holding it. Defaults to this repository. */
  repository?: string;
  /** The id of {@link WorkflowRequirement.repository}, resolved or written. */
  repository_id?: PositiveInteger;
  /** Branch or tag to take the file from. */
  ref?: string;
  /** Commit to take the file from. */
  sha?: string;
}

/**
 * When an actor may bypass a ruleset.
 *
 * `pull_request` only lets the actor past on a pull request, and GitHub
 * accepts it on branch rulesets only. `exempt` skips the rules entirely and
 * writes no bypass entry to the audit log, so it is the one mode that leaves
 * no trace of having been used.
 */
export type BypassMode = 'always' | 'pull_request' | 'exempt';

/**
 * Actors that may bypass a ruleset, grouped by the mode they bypass in.
 *
 * Grouping by mode rather than listing each actor with its own is what keeps
 * the common case — one exception, granted to several people at once — from
 * repeating the mode on every line. A policy that needs two modes writes two
 * groups.
 *
 * Everything here is named except `roles`. GitHub's ruleset endpoints take a
 * repository role as a numeric id, and its REST surface has no route that maps
 * a repository-role name to one: only *organization* roles can be listed. So
 * the number is what a policy writes, rather than a name octoform would have
 * to translate through a table it cannot verify.
 */
export interface RulesetBypass {
  /** Defaults to `always`. */
  mode?: BypassMode;
  /** GitHub logins. */
  users?: string[];
  /** Team slugs. Organization repositories only. */
  teams?: string[];
  /** GitHub App slugs. */
  apps?: string[];
  /** Repository role ids. */
  roles?: PositiveInteger[];
  /** Every deploy key on the repository, which GitHub grants as one actor. */
  deploy_keys?: boolean;
  /** Organization owners. Organization repositories only. */
  organization_admins?: boolean;
}

/**
 * A desired ruleset.
 *
 * Exactly one of the three target keys says what the ruleset governs, and the
 * key names which. A single `target` field plus a shared list of patterns
 * would let a file say `target: tag` beside `target_branches`, which is a
 * disagreement nothing could resolve.
 */
export interface RulesetPolicy extends RuleSettings {
  name: string;
  /** Branch names or patterns, including `~DEFAULT_BRANCH` and `~ALL`. */
  target_branches?: string[];
  /** Tag names or patterns. */
  target_tags?: string[];
  /** A push ruleset, which governs the whole repository and matches no refs. */
  target_pushes?: boolean;
  /**
   * Refs matching any of these are exempt, whatever the target matched. When
   * undeclared, an update keeps the stored exclusions if the target is the
   * same; an empty list clears them.
   */
  exclude?: string[];
  /** When undeclared, an update keeps the stored value and a new ruleset is `active`. */
  enforcement?: RulesetEnforcement;
  /**
   * Who may bypass these rules. Omitting this keeps whoever GitHub already
   * lets past; an empty list is what removes them.
   */
  bypass?: RulesetBypass[];
}

/**
 * Who holds an organization role.
 *
 * The same shape and the same default as a team's membership, because it is
 * the same question: additive unless the file says otherwise, so nobody loses
 * a role for not being written down.
 */
export interface RoleHolders {
  /** Logins that hold the role directly. */
  users?: string[];
  /** Team slugs whose members hold it. */
  teams?: string[];
  /** Revoke the role from anyone the lists do not name. */
  authoritative?: boolean;
}

/** What someone is on a team: an ordinary member, or one who administers it. */
export type TeamRole = 'member' | 'maintainer';

/**
 * Who is on a team.
 *
 * Additive unless the file says otherwise, for the reason absence means
 * "not managed" everywhere else: deleting a line from a configuration file
 * should not quietly take somebody's access away.
 */
export interface TeamMembership {
  /** Logins who administer the team. */
  maintainers?: string[];
  /** Logins who belong to it without administering it. */
  members?: string[];
  /**
   * Remove anyone the lists do not name.
   *
   * Off unless asked for, and refused when the lists are empty: an
   * authoritative block naming nobody empties the team, and emptying a team is
   * not something anyone says by leaving a section blank.
   */
  authoritative?: boolean;
}

/**
 * A desired team, declared under the slug GitHub addresses it by.
 *
 * The slug is the key rather than a field because it is the handle every
 * endpoint takes and the handle another team names as its parent. `name` is
 * what the team is called, which GitHub re-slugs when it changes — so a rename
 * says which slug the team currently has, the same way a label does.
 */
export interface TeamPolicy {
  /** Display name. Defaults to the slug it is declared under. */
  name?: string;
  description?: string;
  /**
   * `secret` is visible only to its own members and the owners; `closed` is
   * visible to the whole organization. A nested team cannot be secret, and
   * neither can a team that has children.
   */
  privacy?: 'secret' | 'closed';
  /** Whether members are notified when the team is mentioned. */
  notifications?: boolean;
  /** Slug of the team this one sits under. Empty lifts it back to the top. */
  parent?: string;
  membership?: TeamMembership;
  /**
   * Slugs this team may currently have, for a rename. Without it a renamed
   * team reads as missing, and creating it again would leave two.
   */
  rename_from?: string[];
  mode?: CollectionMode;
}

/**
 * A custom property a repository must carry for a ruleset to reach it.
 *
 * `source` distinguishes a property the organization defined from one GitHub
 * maintains itself, and defaults to the organization's own — which is the only
 * kind anything else in this configuration can declare.
 */
export interface RulesetPropertyMatch {
  name: string;
  /** Any one of these values matches. */
  values: string[];
  source?: 'custom' | 'system';
}

/**
 * Which repositories an organization ruleset reaches.
 *
 * By name or by property, never both: GitHub's conditions take one repository
 * form beside the refs, and a ruleset declaring two would be a question the
 * API has already answered by refusing it.
 */
export interface RulesetRepositories {
  /** Names or patterns. `~ALL` is GitHub's word for every repository. */
  include?: string[];
  /** Names or patterns the ruleset does not reach, whatever else matched. */
  exclude?: string[];
  /** Repositories carrying all of these property values. */
  properties?: RulesetPropertyMatch[];
  /** Repositories carrying any of these are exempt. */
  exclude_properties?: RulesetPropertyMatch[];
  /**
   * Prevent the repositories this reaches from being renamed. A field of the
   * name condition, so it cannot be asked for alongside property targeting.
   */
  protected?: boolean;
}

/**
 * A ruleset an organization applies to repositories it selects, rather than
 * one a repository carries.
 *
 * The rules are the same rules, which is why this extends the repository
 * policy instead of restating it. What it adds is the only thing an
 * organization ruleset has that a repository's cannot: a way of saying which
 * repositories it is about.
 */
export interface OrganizationRulesetPolicy extends RulesetPolicy {
  repositories: RulesetRepositories;
}

/** Whether an Actions policy is enforced, only evaluated, or off. */
export type ActionsPolicyEnforcement = 'active' | 'disabled' | 'evaluate';

/** An event that can trigger a workflow, as an Actions policy names it. */
export type ActionsPolicyEvent =
  | 'branch_protection_rule'
  | 'check_run'
  | 'check_suite'
  | 'create'
  | 'delete'
  | 'deployment'
  | 'deployment_status'
  | 'discussion'
  | 'discussion_comment'
  | 'fork'
  | 'gollum'
  | 'image_version'
  | 'issue_comment'
  | 'issues'
  | 'label'
  | 'merge_group'
  | 'milestone'
  | 'page_build'
  | 'project'
  | 'project_card'
  | 'project_column'
  | 'public'
  | 'pull_request'
  | 'pull_request_review'
  | 'pull_request_review_comment'
  | 'pull_request_target'
  | 'push'
  | 'registry_package'
  | 'release'
  | 'repository_dispatch'
  | 'schedule'
  | 'status'
  | 'watch'
  | 'workflow_call'
  | 'workflow_dispatch'
  | 'workflow_run';

/** Who may trigger the workflows an Actions policy covers. */
export interface ActionsPolicyActors {
  /** Logins. One ending in `[bot]` is sent as a bot. */
  users?: string[];
  /** Team slugs, which only an organization has. */
  teams?: string[];
  /** App slugs. */
  apps?: string[];
  /**
   * Repository role ids.
   */
  roles?: PositiveInteger[];
}

/**
 * A workflow execution protection policy of GitHub Actions.
 *
 * A key that is left out keeps what the stored policy has. A policy that is not
 * declared is left alone, and none is ever deleted.
 */
export interface ActionsProtectionPolicy {
  /** Policies are matched by name. */
  name: string;
  /** A new policy is `active` unless it says otherwise. */
  enforcement?: ActionsPolicyEnforcement;
  /** Workflow path patterns the policy covers. `~ALL` stands alone. */
  workflows?: string[];
  /** Workflow path patterns the policy does not cover. */
  exclude_workflows?: string[];
  /** The events that may trigger a covered workflow. An empty list allows none. */
  allowed_events?: ActionsPolicyEvent[];
  /** Who may trigger a covered workflow. An empty mapping allows nobody. */
  allowed_actors?: ActionsPolicyActors;
  /** Whether a covered workflow needs a lockfile. `false` removes the rule. */
  require_lockfile?: boolean;
}

/** An Actions policy an organization applies to repositories it selects. */
export interface OrganizationActionsProtectionPolicy extends ActionsProtectionPolicy {
  repositories: RulesetRepositories;
}

/**
 * Who a branch-protection restriction names.
 *
 * Users are logins, teams are slugs and apps are slugs — GitHub's protection
 * endpoint takes them by name rather than by id, unlike its ruleset bypass
 * actors, so nothing here has to be resolved before it can be sent.
 */
export interface BranchRestrictions {
  users?: string[];
  teams?: string[];
  apps?: string[];
}

/**
 * Everything classic branch protection can enforce on one branch.
 *
 * GitHub's own model spells several of these as permissions rather than
 * restrictions — `allow_force_pushes` rather than `block_force_push`, which is
 * how the ruleset model spells the same idea. Both spellings are kept as their
 * own API uses them: a file that governs a branch through protection and a
 * file that governs it through a ruleset are talking to different features,
 * and making them look identical would hide which one is in force.
 */
export interface BranchProtectionSettings {
  required_checks?: string[];
  strict_required_checks?: boolean;
  /** Apply every rule here to administrators too. */
  enforce_admins?: boolean;
  /** Require a pull request. The review keys below configure it and imply it. */
  require_pull_request?: boolean;
  required_approvals?: ProtectionApprovals;
  dismiss_stale_reviews?: boolean;
  require_code_owner_review?: boolean;
  require_last_push_approval?: boolean;
  /** Who may dismiss a review. */
  dismissal_restrictions?: BranchRestrictions;
  /** Who may merge without the required reviews. */
  bypass_pull_request_allowances?: BranchRestrictions;
  /** Who may push at all. Organization repositories only. */
  restrict_pushes?: BranchRestrictions;
  require_linear_history?: boolean;
  allow_force_pushes?: boolean;
  allow_deletions?: boolean;
  block_creations?: boolean;
  require_conversation_resolution?: boolean;
  /** Make the branch read-only, for everyone. */
  lock_branch?: boolean;
  allow_fork_syncing?: boolean;
  require_signatures?: boolean;
}

/** Classic branch protection for one branch, named. */
export interface BranchProtectionPolicy extends BranchProtectionSettings {
  branch: string;
}

/**
 * A permission level on a repository.
 *
 * The five built-in levels are `read`, `triage`, `write`, `maintain` and
 * `admin`. GitHub's own endpoints disagree about two of their names — the
 * grant endpoints take `pull` and `push`, invitations take `read` and `write`,
 * and a collaborator reads back as whichever the API of the day prefers — so
 * both spellings are accepted here and translated at the boundary.
 *
 * The set is open because an organization can define custom repository roles,
 * which are granted by name. Anything octoform does not recognize as built-in
 * is passed through as one of those.
 *
 * `none` is octoform's own word, not GitHub's: it revokes the grant. It has to
 * be written, because a login simply left out of the policy is left alone.
 */
export type AccessLevel = string;

/**
 * Who may work on a repository, and at what level.
 *
 * Only the logins and slugs named here are managed. Somebody who was given
 * access by hand and never written down is not a difference to correct — this
 * is not the place to discover them — which is why revoking has to be spelled
 * `none` rather than expressed by deletion from the file.
 */
export interface AccessPolicy {
  /** GitHub logins, each with the level to grant them directly. */
  users?: Record<string, Managed<AccessLevel>>;
  /** Team slugs, each with the level to grant them. Organizations only. */
  teams?: Record<string, Managed<AccessLevel>>;
}

/**
 * Whether an entry of a collection should exist at all.
 *
 * `absent` is how a collection entry is removed, because leaving it out of the
 * file means "not managed" everywhere else and cannot mean "delete" here
 * without making an incomplete file dangerous.
 */
export type CollectionMode = 'present' | 'absent';

/** A desired issue label. */
export interface LabelPolicy {
  name: string;
  /** Six hex digits, with or without the leading `#`. */
  color?: string;
  description?: string;
  /**
   * Rename a label that currently has one of these names, instead of creating
   * a second one. Deleting and recreating would take the label off every issue
   * it is on, which is not a thing a rename should do.
   */
  rename_from?: string[];
  mode?: CollectionMode;
}

/** A desired milestone. */
export interface MilestonePolicy {
  title: string;
  description?: string;
  /** Due date as `YYYY-MM-DD`. */
  due?: string;
  /** Closing a milestone retires it without detaching it from its issues. */
  state?: 'open' | 'closed';
  /** Rename a milestone that currently has one of these titles. */
  rename_from?: string[];
  mode?: CollectionMode;
}

/**
 * A custom property value: one string, or several for a multi-select.
 *
 * An empty string or an empty list unsets the property, which is the same
 * absence an empty repository description means. `null` cannot be used for it:
 * that already means "stop managing this" everywhere in the configuration.
 */
export type PropertyValue = string | string[];

/** What kind of value a custom property holds. */
export type PropertyValueType = 'string' | 'url' | 'true_false' | 'single_select' | 'multi_select';

/**
 * Who may set a property's value on a repository.
 *
 * This is the setting that decides which of GitHub's two endpoints can write
 * the value at all: with `org_actors`, the repository's own endpoint is not
 * open to the repository's admins.
 */
export type PropertyEditors = 'org_actors' | 'org_and_repo_actors';

/**
 * A custom property as the organization defines it, rather than as a
 * repository answers it.
 *
 * Every field is optional except the type, and an unstated field keeps
 * whatever the organization has: GitHub does not document what a write does
 * with an omitted field, so octoform reads the current definition and sends
 * the declared fields on top of it.
 */
export interface PropertyDefinition {
  value_type: PropertyValueType;
  /** Short description, shown wherever the property is offered. */
  description?: string;
  /** Whether every repository must carry a value for it. */
  required?: boolean;
  /**
   * The value a repository gets when it states none. Empty means no default,
   * since `null` already means "stop managing this".
   */
  default_value?: PropertyValue;
  /** The values a select may take, up to the 200 GitHub stores. */
  allowed_values?: string[];
  values_editable_by?: PropertyEditors;
  /** Whether a repository must answer rather than inherit the default. */
  require_explicit_values?: boolean;
  mode?: CollectionMode;
}

/** Minutes a deployment waits, a whole number from 0 to 43200. */
export type WaitMinutes = number;

/** The branch and tag patterns that may deploy. Both lists are complete. */
export interface DeploymentPatterns {
  branches?: string[];
  tags?: string[];
}

/** What may deploy to an environment. */
export type DeploymentSource = 'any' | 'protected_branches' | DeploymentPatterns;

/** Desired deployment environment. Only the keys written are managed. */
export interface EnvironmentPolicy {
  name: string;
  /**
   * GitHub logins that must approve a deployment. With `team_reviewers`, at most
   * six.
   */
  reviewers?: string[];
  /** Team slugs that may approve a deployment. Organizations only. */
  team_reviewers?: string[];
  prevent_self_review?: Toggle;
  /** Minutes a deployment waits before it may proceed. */
  wait_minutes?: Managed<WaitMinutes>;
  deploy_from?: Managed<DeploymentSource>;
  /** Slugs of the GitHub Apps that guard a deployment. The list is complete. */
  protection_apps?: string[];
  /** Variables by name, which GitHub compares without case. */
  variables?: Record<string, Managed<VariableDeclaration>>;
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<SecretDeclaration>>;
  /** `absent` removes the environment, with its secrets and variables. */
  mode?: CollectionMode;
}

/**
 * What octoform is allowed to do to a file in a repository.
 *
 * There is one mode and it is the whole boundary: a file that is not there is
 * created, and a file that is there is left exactly as it is, whatever it
 * contains. Nothing here overwrites and nothing here deletes. A repository's
 * files are the one thing octoform manages that people edit by hand every day,
 * and a governance run that quietly reverted somebody's edit would be worse
 * than one that did nothing at all.
 *
 * This is also why the existing content is never fetched to compare against:
 * a difference octoform refuses to correct is not worth reporting on every run
 * for the life of the repository.
 */
export type FileMode = 'create-if-missing';

/** Desired create-if-missing repository file. */
export interface FilePolicy {
  path: string;
  /**
   * Path to the local file to copy, relative to the configuration file that
   * declares it, and refused if it resolves outside that file's directory.
   */
  from: string;
  mode: FileMode;
  /**
   * Message for the commit that creates the file.
   *
   * Worth setting where the repository's own rules constrain commit messages —
   * which octoform can be the thing that put there, so its own commit is
   * exactly the one that would be refused.
   */
  message?: string;
  /**
   * Branch to create the file on. Defaults to the repository's default branch,
   * which is also the one most likely to refuse a direct push.
   */
  branch?: string;
}

/** A whole number of at least one. */
export type PositiveInteger = number;

/** A whole number of at least zero. */
export type NonNegativeInteger = number;

/** Approving reviews a ruleset asks for, a whole number from 0 to 10. */
export type RulesetApprovals = number;

/** Approving reviews classic branch protection asks for, a whole number from 0 to 6. */
export type ProtectionApprovals = number;

/** Entries of a merge queue, a whole number from 0 to 100. */
export type MergeQueueEntries = number;

/** Minutes a merge queue waits for its group, a whole number from 0 to 360. */
export type MergeQueueWaitMinutes = number;

/** Minutes a required check has to report, a whole number from 1 to 360. */
export type CheckTimeoutMinutes = number;

/** The largest file a push may hold, in megabytes, a whole number from 1 to 100. */
export type FileSizeMegabytes = number;

/** The longest path a push may hold, in characters, a whole number from 1 to 32767. */
export type FilePathLength = number;

/** Which actions and reusable workflows may run. */
export type AllowedActions = 'all' | 'local_only' | 'selected';

/** What the workflow token may do to the repository by default. */
export type WorkflowTokenPermission = 'read' | 'write';

/** Which other repositories may use the actions and workflows of a private one. */
export type ActionsAccessLevel = 'none' | 'user' | 'organization';

/** Whose pull requests from forks wait for approval before workflows run. */
export type ForkApprovalPolicy =
  'first_time_contributors_new_to_github' | 'first_time_contributors' | 'all_external_contributors';

/** What `allowed_actions: selected` lets through. */
export interface SelectedActionsPolicy {
  /** Actions published by GitHub. */
  github_owned?: Toggle;
  /** Actions by creators GitHub has verified. */
  verified?: Toggle;
  /** Further actions and reusable workflows. The list is complete. */
  patterns?: Managed<string[]>;
}

/** The defaults of the token handed to workflows. */
export interface WorkflowPermissionsPolicy {
  default?: Managed<WorkflowTokenPermission>;
  /** Whether workflows may approve pull requests. */
  can_approve_pull_requests?: Toggle;
}

/** What workflows of pull requests from forks of a private repository may do. */
export interface PrivateForkPolicy {
  run_workflows?: Toggle;
  send_write_tokens?: Toggle;
  send_secrets_and_variables?: Toggle;
  require_approval?: Toggle;
}

/** How workflows of pull requests from forks are treated. */
export interface ForkPullRequestsPolicy {
  approval?: Managed<ForkApprovalPolicy>;
  /** Private and internal repositories only. */
  private?: PrivateForkPolicy;
}

/** Limits of the Actions cache. */
export interface ActionsCachePolicy {
  retention_days?: Managed<PositiveInteger>;
  size_gb?: Managed<PositiveInteger>;
}

/** The subject claim of the OpenID Connect token issued to workflows. */
export interface OidcSubjectPolicy {
  use_default?: Toggle;
  /** Claim keys in the order they make up the subject. Needs `use_default: false`. */
  claims?: Managed<string[]>;
  /** Whether the subject identifies the repository by immutable ids. */
  immutable?: Toggle;
}

/** A variable written as a mapping. */
export interface VariableSetting {
  value?: string;
  /** `absent` removes the variable. */
  mode?: CollectionMode;
}

/** A variable's value, alone or in a mapping. Variables are not secrets. */
export type VariableDeclaration = string | VariableSetting;

/**
 * A secret of a repository or an environment. GitHub never gives a value back,
 * so the configuration names where it comes from and never holds it.
 */
export interface SecretDeclaration {
  /**
   * The environment variable that holds the value, named
   * `OCTOFORM_SECRET_*`. Required unless `mode` is `absent`.
   */
  from_env?: string;
  /**
   * Send the value again when the secret was last updated before this moment:
   * `YYYY-MM-DD`, meaning midnight UTC, or `YYYY-MM-DDTHH:MM:SSZ`.
   */
  updated_since?: string;
  /** `absent` removes the secret. */
  mode?: CollectionMode;
}

/** Desired GitHub Actions configuration of a repository. */
export interface ActionsPolicy {
  enabled?: Toggle;
  allowed_actions?: Managed<AllowedActions>;
  /** Needs `allowed_actions: selected`. */
  selected_actions?: SelectedActionsPolicy;
  sha_pinning_required?: Toggle;
  workflow_permissions?: WorkflowPermissionsPolicy;
  /** Private and internal repositories only. */
  access_level?: Managed<ActionsAccessLevel>;
  fork_pull_requests?: ForkPullRequestsPolicy;
  /** Days that artifacts and logs are kept. */
  retention_days?: Managed<PositiveInteger>;
  cache?: ActionsCachePolicy;
  oidc_subject?: OidcSubjectPolicy;
  /** Variables by name, which GitHub compares without case. */
  variables?: Record<string, Managed<VariableDeclaration>>;
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<SecretDeclaration>>;
}

/** Desired Dependabot configuration of a repository. */
export interface DependabotPolicy {
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<SecretDeclaration>>;
}

/** Which severities of Copilot code review comments are held back. */
export type CopilotSeverityFilter = 'no_filter' | 'low' | 'low_and_medium';

/** Desired Copilot code review settings of a repository. They do not turn the review on. */
export interface CopilotCodeReviewPolicy {
  /** A review effort GitHub offers the repository, or `inherit`. */
  effort?: string;
  severity_filter?: CopilotSeverityFilter;
  custom_instructions?: boolean;
  mcp?: boolean;
  cross_repo_context?: boolean;
}

/** Desired Copilot settings of a repository. */
export interface CopilotPolicy {
  code_review?: CopilotCodeReviewPolicy;
}

/** How many pull requests a user can have open, a whole number from 1 to 1000. */
export type OpenPullRequestLimit = number;

/** A limit on how many pull requests a user can have open at a time. */
export interface PullRequestCapPolicy {
  enabled?: boolean;
  max_open?: OpenPullRequestLimit;
  /** Whether draft pull requests count toward the cap. */
  include_drafts?: boolean;
}

/** The pull request cap of a repository, with who it does not apply to. */
export interface RepositoryPullRequestCapPolicy extends PullRequestCapPolicy {
  /** The logins the cap does not apply to, at most 100. Complete. */
  bypass?: string[];
}

/** Desired limits on interactions with a repository. */
export interface InteractionsPolicy {
  pull_request_cap?: RepositoryPullRequestCapPolicy;
}

/** Desired limits on interactions with the repositories of an organization. */
export interface OrganizationInteractionsPolicy {
  pull_request_cap?: PullRequestCapPolicy;
}

/** Desired Codespaces configuration of a repository. */
export interface CodespacesPolicy {
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<SecretDeclaration>>;
}

/** A webhook of a repository or an organization, identified by its URL. */
export interface WebhookPolicy {
  /** An absolute `http` or `https` URL without user information. */
  url: string;
  /** URLs the hook may still have. */
  rename_from?: string[];
  /** Needed to create the hook. `*` stands alone. */
  events?: string[];
  active?: boolean;
  content_type?: 'json' | 'form';
  insecure_ssl?: boolean;
  secret?: SecretDeclaration;
  /** `absent` removes the hook, and takes no other key but `url`. */
  mode?: CollectionMode;
}

/** A reference in a repository that links elsewhere, identified by its prefix. */
export interface AutolinkPolicy {
  prefix: string;
  /** An `http` or `https` URL holding `<num>`. Needed unless `mode` is `absent`. */
  url?: string;
  /** Whether the reference may hold letters. GitHub creates one with `true`. */
  alphanumeric?: boolean;
  /** `absent` removes the autolink, and takes no other key but `prefix`. */
  mode?: CollectionMode;
}

/** A public key that reaches one repository, identified by its type and material. */
export interface DeployKeyPolicy {
  /** Needed unless `mode` is `absent`. */
  title?: string;
  /** One line of an SSH public key. */
  key: string;
  /** `true` when left out. */
  read_only?: boolean;
  /** `absent` removes the key, and takes no other key but `key`. */
  mode?: CollectionMode;
}

/** The branch and directory a site is published from. */
export interface PagesSourcePolicy {
  branch?: string;
  /** `/` when left out. */
  path?: '/' | '/docs';
}

/** The GitHub Pages site of a repository. */
export interface PagesPolicy {
  /** Needed to create a site. */
  build?: 'workflow' | 'branch';
  /** Belongs to `build: branch`, which needs it. */
  source?: PagesSourcePolicy | null;
  /** The custom domain, a host name. An empty string removes it. */
  domain?: string;
  https_enforced?: boolean;
  /** `absent` removes the site, and takes no other key. */
  mode?: CollectionMode;
}

/** Everything that can be declared at any level of the precedence chain. */
export interface PolicySet {
  /**
   * Named entries of the root `policies` block to fold in before this layer's
   * own keys, in declaration order.
   *
   * A policy is a reusable fragment of ordinary policy, nothing more: it has no
   * meaning of its own and cannot express anything a layer could not express
   * inline. Referencing one never overrides a key the referencing layer states
   * itself, so reading a layer top to bottom still tells the whole story.
   */
  policies?: string[];
  /**
   * When false, the repository is still inventoried and audited but no policy
   * is applied to it. Distinct from `exclude`, which drops it entirely.
   */
  manage?: boolean;
  features?: FeaturePolicy;
  merge?: MergePolicy;
  security?: SecurityPolicy;
  repo?: RepoPolicy;
  default_branch?: DefaultBranchPolicy;
  ensure_branches?: string[];
  branch_protection?: BranchProtectionPolicy[];
  rulesets?: RulesetPolicy[];
  /** Workflow execution protection policies of the repository. */
  actions_policies?: ActionsProtectionPolicy[];
  access?: AccessPolicy;
  labels?: LabelPolicy[];
  milestones?: MilestonePolicy[];
  /** Custom property values, by property name. Organizations only. */
  properties?: Record<string, Managed<PropertyValue>>;
  environments?: EnvironmentPolicy[];
  actions?: ActionsPolicy;
  dependabot?: DependabotPolicy;
  codespaces?: CodespacesPolicy;
  copilot?: CopilotPolicy;
  interactions?: InteractionsPolicy;
  webhooks?: WebhookPolicy[];
  autolinks?: AutolinkPolicy[];
  deploy_keys?: DeployKeyPolicy[];
  pages?: PagesPolicy;
  files?: FilePolicy[];
}

/**
 * The level of access every organization member has to every repository the
 * organization owns, before any team or collaborator grant adds to it.
 *
 * `none` is the only value that makes a repository's own access policy the
 * whole story; anything else is a floor no repository can go below.
 */
export type BasePermission = 'none' | 'read' | 'write' | 'admin';

/** Desired state for the organization's public profile. */
export interface OrganizationProfile {
  /** Display name, which is not the login and does not change the login. */
  name?: Managed<string>;
  description?: Managed<string>;
  company?: Managed<string>;
  /** Website, which GitHub's API calls `blog`. */
  website?: Managed<string>;
  location?: Managed<string>;
  /** Public contact address, distinct from the billing address. */
  email?: Managed<string>;
  twitter_username?: Managed<string>;
}

/**
 * What organization members may do without being asked.
 *
 * `members_allowed_repository_creation_type` is deliberately absent. GitHub
 * documents it as closing down, and says that using it overrides
 * `create_repositories` — so a file that set both would have the field on its
 * way out silently win. The three per-visibility switches say the same thing
 * without that hazard.
 */
export interface OrganizationMemberPolicy {
  /** What every member gets on every repository, before any grant adds to it. */
  base_permission?: Managed<BasePermission>;
  create_repositories?: Toggle;
  create_public_repositories?: Toggle;
  create_private_repositories?: Toggle;
  /** Enterprise Cloud only; GitHub ignores it elsewhere. */
  create_internal_repositories?: Toggle;
  /** Whether a private repository of this organization can be forked at all. */
  fork_private_repositories?: Toggle;
  create_pages?: Toggle;
  create_public_pages?: Toggle;
  create_private_pages?: Toggle;
  /** Require every web commit to be signed off, across the organization. */
  web_commit_signoff_required?: Toggle;
  /** Whether repositories may use deploy keys at all. */
  deploy_keys_enabled?: Toggle;
  organization_projects?: Toggle;
  repository_projects?: Toggle;
}

/** Which repositories a setting of an organization reaches. */
export type RepositorySelection = 'all' | 'none' | 'selected';

/** Which repositories of an organization can use a runner group or a variable. */
export type OrganizationVisibility = 'all' | 'private' | 'selected';

/** Which repositories may use self-hosted runners. */
export interface SelfHostedRunnersPolicy {
  enabled_repositories?: Managed<RepositorySelection>;
  /** Complete. Needs `enabled_repositories: selected`. */
  repositories?: Managed<string[]>;
}

/** What the OpenID Connect subject of an organization's workflows holds. */
export interface OrganizationOidcSubjectPolicy {
  /** Claim keys in the order they make up the subject. */
  claims?: Managed<string[]>;
  /** Whether the subject identifies repositories by immutable ids. */
  immutable?: Toggle;
  /** Custom properties added to the token. Complete. */
  properties?: Managed<string[]>;
}

/** Desired runner group. Only the keys written are managed. */
export interface RunnerGroupPolicy {
  visibility?: Managed<OrganizationVisibility>;
  /** Complete. Needs `visibility: selected`. */
  repositories?: Managed<string[]>;
  allows_public_repositories?: Toggle;
  /** The workflows that may use the group. An empty list lifts the restriction. */
  workflows?: Managed<string[]>;
  /** `absent` removes the group. */
  mode?: CollectionMode;
}

/** An organization variable written as a mapping. */
export interface OrganizationVariableSetting {
  value?: string;
  /** Needed to create the variable. */
  visibility?: OrganizationVisibility;
  /** Complete. Needs `visibility: selected`, which needs it too. */
  repositories?: string[];
  /** `absent` removes the variable. */
  mode?: CollectionMode;
}

/** An organization variable's value, alone or in a mapping. */
export type OrganizationVariableDeclaration = string | OrganizationVariableSetting;

/** A secret of an organization. */
export interface OrganizationSecretDeclaration extends SecretDeclaration {
  /** Needed to create the secret. A change sends the value again. */
  visibility?: OrganizationVisibility;
  /** Complete. Needs `visibility: selected`, which needs it too. */
  repositories?: string[];
}

/** Desired GitHub Actions configuration of an organization. */
export interface OrganizationActionsPolicy {
  enabled_repositories?: Managed<RepositorySelection>;
  /** Complete. Needs `enabled_repositories: selected`. */
  repositories?: Managed<string[]>;
  allowed_actions?: Managed<AllowedActions>;
  /** Needs `allowed_actions: selected`. */
  selected_actions?: SelectedActionsPolicy;
  sha_pinning_required?: Toggle;
  workflow_permissions?: WorkflowPermissionsPolicy;
  fork_pull_requests?: ForkPullRequestsPolicy;
  /** Days that artifacts and logs are kept. */
  retention_days?: Managed<PositiveInteger>;
  self_hosted_runners?: SelfHostedRunnersPolicy;
  oidc_subject?: OrganizationOidcSubjectPolicy;
  /** Runner groups by name, which GitHub compares without case. */
  runner_groups?: Record<string, Managed<RunnerGroupPolicy>>;
  /** Variables by name, which GitHub compares without case. */
  variables?: Record<string, Managed<OrganizationVariableDeclaration>>;
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<OrganizationSecretDeclaration>>;
}

/** What Dependabot may read of an organization without a repository listed. */
export type DependabotDefaultLevel = 'public' | 'internal';

/** Desired Dependabot configuration of an organization. */
export interface OrganizationDependabotPolicy {
  /** GitHub has no way to clear it once set. */
  default_level?: Managed<DependabotDefaultLevel>;
  /** The private or internal repositories Dependabot may read for updates. Complete. */
  repositories?: Managed<string[]>;
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<OrganizationSecretDeclaration>>;
}

/** Desired Codespaces configuration of an organization. */
export interface OrganizationCodespacesPolicy {
  /** Secrets by name, which GitHub compares without case. */
  secrets?: Record<string, Managed<OrganizationSecretDeclaration>>;
}

/**
 * Which runner reviews code with Copilot. A runner inherited from the coding
 * agent that already has the declared values is left as inherited.
 */
export interface CopilotRunnerPolicy {
  type?: 'standard' | 'labeled';
  /** For a labeled runner, which needs these or a group. Complete. */
  labels?: string[];
  /** For a labeled runner. */
  group?: string;
  allow_repository_customization?: boolean;
}

/** Desired Copilot code review settings of an organization. */
export interface OrganizationCopilotCodeReviewPolicy {
  /** A review effort GitHub offers the organization, or `inherit`. */
  default_effort?: string;
  runner?: CopilotRunnerPolicy;
}

/** Desired Copilot settings of an organization. */
export interface OrganizationCopilotPolicy {
  code_review?: OrganizationCopilotCodeReviewPolicy;
}

/** A setting of a security configuration, as GitHub spells it. */
export type SecurityConfigurationValue = 'enabled' | 'disabled' | 'not_set';

/** The settings of a security configuration, by GitHub's own names. */
export interface SecurityConfigurationSettings {
  advanced_security?: 'enabled' | 'disabled' | 'code_security' | 'secret_protection';
  dependency_graph?: SecurityConfigurationValue;
  dependency_graph_autosubmit_action?: SecurityConfigurationValue;
  dependabot_alerts?: SecurityConfigurationValue;
  dependabot_reachability?: SecurityConfigurationValue;
  dependabot_security_updates?: SecurityConfigurationValue;
  dependabot_delegated_alert_dismissal?: SecurityConfigurationValue;
  code_security?: SecurityConfigurationValue;
  code_scanning_default_setup?: SecurityConfigurationValue;
  code_scanning_delegated_alert_dismissal?: SecurityConfigurationValue;
  secret_protection?: SecurityConfigurationValue;
  secret_scanning?: SecurityConfigurationValue;
  secret_scanning_push_protection?: SecurityConfigurationValue;
  secret_scanning_delegated_bypass?: SecurityConfigurationValue;
  secret_scanning_validity_checks?: SecurityConfigurationValue;
  secret_scanning_non_provider_patterns?: SecurityConfigurationValue;
  secret_scanning_generic_secrets?: SecurityConfigurationValue;
  secret_scanning_generic_secrets_push_protection?: SecurityConfigurationValue;
  secret_scanning_delegated_alert_dismissal?: SecurityConfigurationValue;
  secret_scanning_extended_metadata?: SecurityConfigurationValue;
  private_vulnerability_reporting?: SecurityConfigurationValue;
  dependency_graph_autosubmit_action_options?: { labeled_runners?: boolean };
  code_scanning_options?: { allow_advanced?: boolean };
  code_scanning_default_setup_options?: {
    runner_type?: 'standard' | 'labeled' | 'not_set';
    runner_label?: string;
  };
}

/** A code security configuration of an organization, matched by its name. */
export interface SecurityConfigurationPolicy {
  name: string;
  /** Former names of the same configuration. */
  rename_from?: string[];
  description?: string;
  settings?: SecurityConfigurationSettings;
  enforcement?: 'enforced' | 'unenforced';
  /** Which new repositories get it. `none` clears it. */
  default_for?: 'all' | 'none' | 'public' | 'private_and_internal';
  /** The complete list of repositories attached to it. */
  repositories?: string[];
  /** `absent` removes it, and takes no other key but `name`. */
  mode?: CollectionMode;
}

/** The repositories whose releases the organization makes immutable. */
export interface ImmutableReleasesPolicy {
  enforced_repositories?: 'all' | 'none' | 'selected';
  /** The complete list, which needs `enforced_repositories: selected`. */
  repositories?: string[];
}

/** The security settings an organization holds for itself. */
export interface OrganizationSecurityPolicy {
  configurations?: SecurityConfigurationPolicy[];
  immutable_releases?: ImmutableReleasesPolicy;
  /** Whether push protection blocks each pattern, by GitHub's token type. */
  push_protection_patterns?: Record<string, 'enabled' | 'disabled' | 'not-set'>;
  /** The AI scans of code scanning, which repositories inherit. */
  ai_scan?: OrganizationAiScanPolicy;
}

/**
 * Desired state for the organization itself, rather than for its repositories.
 *
 * The security defaults for new repositories are absent on purpose: GitHub
 * documents every one of them as closing down on this endpoint, in favor of
 * code security configurations, and a governance tool has no business writing
 * a setting whose own API says to stop using it.
 */
export interface OrganizationPolicy {
  security?: OrganizationSecurityPolicy;
  actions?: OrganizationActionsPolicy;
  dependabot?: OrganizationDependabotPolicy;
  codespaces?: OrganizationCodespacesPolicy;
  copilot?: OrganizationCopilotPolicy;
  interactions?: OrganizationInteractionsPolicy;
  webhooks?: WebhookPolicy[];
  profile?: OrganizationProfile;
  members?: OrganizationMemberPolicy;
  /**
   * Custom property definitions, by name.
   *
   * The organization defines a property; a repository gives it a value under
   * its own `properties`. The same word twice is GitHub's, and the two are not
   * interchangeable: nothing can be declared here that a repository could
   * answer, and no repository can answer a property nobody defined.
   */
  properties?: Record<string, Managed<PropertyDefinition>>;
  /**
   * Rulesets the organization applies to repositories it selects.
   *
   * The same rules a repository can carry, aimed from above. A repository can
   * neither weaken nor remove one, which is what makes this the level at which
   * a rule is actually a rule rather than a default.
   */
  rulesets?: OrganizationRulesetPolicy[];
  /** Workflow execution protection policies aimed at selected repositories. */
  actions_policies?: OrganizationActionsProtectionPolicy[];
  /**
   * Teams, by the slug GitHub addresses each one by.
   *
   * A map rather than a list because a team is referred to by that slug from
   * elsewhere — a child names its parent by it — and a list would make the
   * reference point at a position instead of at a name.
   */
  teams?: Record<string, Managed<TeamPolicy>>;
  /**
   * Who holds each organization role, by the role's name.
   *
   * Assignment only. GitHub's description offers no endpoint that creates an
   * organization role and none at all for custom repository roles, so a name
   * here is a role that already exists — naming one that does not is refused
   * rather than treated as a request to define it.
   */
  roles?: Record<string, Managed<RoleHolders>>;
}

/** A condition used to infer a repository's type when it has none recorded. */
export interface ClassifyRule {
  when: {
    file_exists?: string;
    /** Shallow key/value match against the JSON file named by `file_exists`. */
    json?: Record<string, unknown>;
    visibility?: 'public' | 'private';
  };
  type: string;
}

/** Classification rules and optional organization property storage. */
export interface ClassifyConfig {
  /** Name of the GitHub custom property holding the type. */
  property?: string;
  rules?: ClassifyRule[];
}

/**
 * Audit-only expectations. These never mutate anything; they exist so that
 * "every public repository must have a description" is a line of configuration
 * rather than a branch in the code.
 */
export interface AuditConfig {
  require_description?: { visibility?: 'public' | 'private' };
  require_topics?: { visibility?: 'public' | 'private' };
  max_topics?: NonNegativeInteger;
  require_type?: boolean;
}

/** A repository entry: a policy layer plus the type it is classified as. */
export type RepoEntry = PolicySet & { type?: string };

/** Repositories dropped from every command, by name. */
export interface ExcludeConfig {
  repos?: string[];
}

/**
 * The configuration contract a file is written against.
 *
 * It is not the version of octoform. It changes only when the meaning of an
 * existing key changes, which is what lets a future release read an old file
 * correctly instead of guessing.
 */
export type ConfigVersion = 1;

/** Everything one GitHub owner can declare under `owners`. */
export interface OwnerBlock {
  organization?: OrganizationPolicy;
  classify?: ClassifyConfig;
  audit?: AuditConfig;
  defaults?: PolicySet;
  types?: Record<string, PolicySet>;
  repos?: Record<string, RepoEntry>;
  exclude?: ExcludeConfig;
}

/**
 * A configuration file as it is written, before normalization.
 *
 * Two shapes are accepted. A single-owner file names its account in `owner`
 * and declares policy at the root; a multi-owner file lists accounts under
 * `owners` and keeps the root for what they share. Declaring both is an error:
 * the two cannot be reconciled without deciding, on the author's behalf, which
 * account the root-level policy was meant for.
 */
export interface Config {
  /**
   * The configuration contract version. Optional for a single-owner file so
   * that files written before it existed keep loading; required as soon as
   * `owners` is used, because that shape has never existed without it.
   */
  version?: ConfigVersion;
  /**
   * A GitHub login: an organization or a personal account. octoform tells
   * which one it is by asking the API, not by anything declared here — an
   * organization and a user with the same login are indistinguishable in
   * configuration, and forcing the author to say which invites the file to
   * be wrong about it.
   */
  owner?: string;
  /**
   * Accounts to govern, keyed by GitHub login. Each entry may narrow or
   * override what the root declares for all of them.
   */
  owners?: Record<string, OwnerBlock>;
  /**
   * Other configuration files to merge before this one, most general first.
   * Paths are resolved relative to the file that lists them, so an imported
   * file can itself import further files. This is how a set of type
   * presets is shared across several owners without copying it around: put
   * `types` and `defaults` in a file with no `owner` of its own, and import
   * it from each real configuration.
   */
  imports?: string[];
  /**
   * Reusable policy fragments, keyed by a name of the author's choosing, that
   * any layer folds in through its own `policies` list. A policy may reference
   * other policies; a reference cycle is reported with the full chain.
   */
  policies?: Record<string, PolicySet>;
  organization?: OrganizationPolicy;
  classify?: ClassifyConfig;
  audit?: AuditConfig;
  defaults?: PolicySet;
  types?: Record<string, PolicySet>;
  /**
   * Per-repository overrides. Only valid in a single-owner file: a bare
   * repository name identifies nothing on its own once more than one account
   * is in scope, so a multi-owner file declares these under their owner.
   */
  repos?: Record<string, RepoEntry>;
  exclude?: ExcludeConfig;
}

/**
 * Everything that applies to exactly one GitHub owner, with imports folded in,
 * policy references expanded and the shared root layered underneath.
 *
 * This is what every command consumes. Neither shape of the authored file
 * survives into it, so nothing downstream has to know which one was written.
 */
export interface OwnerScope {
  owner: string;
  organization?: OrganizationPolicy;
  classify?: ClassifyConfig;
  audit?: AuditConfig;
  defaults?: PolicySet;
  types?: Record<string, PolicySet>;
  repos?: Record<string, RepoEntry>;
  exclude?: ExcludeConfig;
}

/** A loaded configuration, normalized to one scope per owner. */
export interface ResolvedConfig {
  version: ConfigVersion;
  /** In the order the owners were declared, which is the order they are run. */
  owners: OwnerScope[];
}
