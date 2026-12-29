/** The shape of a repository as octoform observes and reconciles it. */

import type { UNREADABLE } from '../config/sentinels.js';
import type {
  ActionsAccessLevel,
  ActionsPolicyEnforcement,
  AllowedActions,
  BranchProtectionSettings,
  CopilotSeverityFilter,
  ForkApprovalPolicy,
  PropertyEditors,
  PropertyValue,
  PropertyValueType,
  RuleSettings,
  RulesetEnforcement,
  RulesetRepositories,
  RulesetTarget,
  TeamRole,
  WorkflowTokenPermission,
} from './config.js';
import type { Resolution, StoredActor } from './identity.js';
import type { BlockedCode, ReadFailure, ReadFailures, WarningCode } from './diagnostics.js';

/**
 * Whether `owner` turned out to be an organization or a personal account.
 * Several features are organization-only (custom properties, organization
 * rulesets), so this changes what gets probed and how findings are worded —
 * never what the configuration is allowed to say.
 */
export type OwnerKind = 'org' | 'user';

/** A repository as octoform sees it, before any policy is applied. */
export interface RepoState {
  name: string;
  visibility: 'public' | 'private' | 'internal';
  archived: boolean;
  default_branch: string;
  description: string | null;
  homepage: string | null;
  topics: string[];
  /** Whether there is a Pages site, once the repository itself has been read. */
  has_pages?: boolean;
  /** Resolved type, from the custom property or from `repos.<name>.type`. */
  type?: string;
}

/** An observed scalar setting or explicit unreadable sentinel. */
export type SettingValue = boolean | string | string[] | null | typeof UNREADABLE;

/** A rule of an Actions policy as GitHub stores it. */
export interface StoredActionsRule {
  type: string;
  parameters?: Record<string, unknown>;
}

/** An actor of an Actions policy as GitHub stores it. */
export interface StoredActionsActor {
  id: number;
  type: string;
}

/** An Actions policy as it exists on GitHub, with every rule it holds. */
export interface ExistingActionsPolicy {
  id: number;
  name: string;
  enforcement: ActionsPolicyEnforcement;
  workflows: { include: string[]; exclude: string[] };
  /** Which repositories an organization policy reaches by name or property. */
  repositories?: RulesetRepositories;
  /** Which repositories an organization policy reaches by id. */
  repositoryIds?: number[];
  /** All rules, those octoform does not model included, to be sent back. */
  rules: StoredActionsRule[];
}

/**
 * A ruleset as it exists on GitHub right now, reduced to the parts octoform
 * manages, plus the parts it must carry back untouched: `plan` must not offer
 * to remove a rule it never knew how to describe.
 */
export interface ExistingRuleset {
  id: number;
  name: string;
  target: RulesetTarget;
  enforcement: RulesetEnforcement;
  include: string[];
  exclude: string[];
  /**
   * Which repositories the ruleset reaches, for an organization's.
   *
   * Absent on a repository's own ruleset, which reaches the repository it is
   * on and has no condition saying so. Kept for the same reason the bypass
   * list is: an update replaces the conditions, so a policy that says nothing
   * about them must still send back what is there.
   */
  repositories?: RulesetRepositories;
  /**
   * Who GitHub currently lets past these rules, by id.
   *
   * Kept for the same reason `unmodelled` is: updating a ruleset replaces its
   * bypass list too, so a policy that says nothing about bypass would revoke
   * every exception if this were dropped.
   */
  bypass: StoredActor[];
  /** The rules octoform models, in the same flat shape a policy declares. */
  rules: RuleSettings;
  /**
   * Rules octoform does not model, kept exactly as GitHub returned them.
   *
   * Updating a ruleset replaces its whole rule list, so anything not sent back
   * is deleted. Carrying these through is the difference between "octoform
   * does not manage that rule" and "octoform silently removed it".
   */
  unmodelled: unknown[];
  /**
   * Stored parameters of modeled rules that no policy key describes, by rule
   * type and as GitHub returned them. Absent when there are none.
   */
  unmodelledParameters?: Record<string, Record<string, unknown>>;
  /** The required status checks as stored, when any is bound to an application. */
  checkBindings?: StoredCheck[];
}

/** A required status check, with the application that has to report it. */
export interface StoredCheck {
  context: string;
  /** Absent when any application may report it. */
  appId?: number;
}

/** Classic protection as it stands, with what a write has to send back. */
export interface ExistingBranchProtection extends BranchProtectionSettings {
  /** The required status checks as stored, when any is bound to an application. */
  checkBindings?: StoredCheck[];
}

/**
 * An environment as it exists on GitHub right now, reduced to what octoform
 * compares. `reviewers` is `UNREADABLE`, never an empty list, when the rules
 * were not described or hold a reviewer that could not be sent back.
 */
export interface ExistingEnvironment {
  name: string;
  /** Logins of the users that review it. */
  reviewers: string[] | typeof UNREADABLE;
  /** Slugs of the teams that review it. Absent when none does. */
  team_reviewers?: string[];
  /** Ids of its reviewers, keyed by `user:<login>` or `team:<slug>` in lower case. */
  reviewer_ids?: Record<string, number>;
  /**
   * The rest of what the environment enforces, which an update has to send
   * back. An update is blocked when this is absent or `UNREADABLE`.
   */
  protection?: EnvironmentProtection | typeof UNREADABLE;
  /** Read when the policy lists deployment patterns. */
  patterns?: ExistingDeploymentPattern[] | typeof UNREADABLE;
  /** The App rules enabled on it, read when the policy lists protection apps. */
  protection_apps?: ExistingProtectionApp[] | typeof UNREADABLE;
  /** The Apps that can be enabled on it, read when one the policy lists is not. */
  available_apps?: DeploymentApp[] | typeof UNREADABLE;
  /** Read when the policy declares variables for it. */
  variables?: ExistingVariable[] | typeof UNREADABLE;
  /** Read when the policy declares secrets for it. */
  secrets?: ExistingSecret[] | typeof UNREADABLE;
}

/** One branch or tag pattern that may deploy to an environment. */
export interface ExistingDeploymentPattern {
  id: number;
  name: string;
  type: 'branch' | 'tag';
}

/** A GitHub App that can guard a deployment. */
export interface DeploymentApp {
  id: number;
  slug: string;
}

/** An App rule enabled on an environment. */
export interface ExistingProtectionApp {
  /** The id of the rule, which removing it names. */
  id: number;
  slug: string;
}

/** What a declared name resolved to, or why it did not. */
export type NameLookup =
  | {
      id: number;
      /** Set when a repository looked up by name is public. */
      public?: true;
    }
  | { problem: string; code?: BlockedCode };

/**
 * The declared reviewers and protection apps that no environment holds yet, by
 * their name in lower case. A name left out is looked up when it is written.
 */
export interface EnvironmentReferences {
  users: Record<string, NameLookup>;
  teams: Record<string, NameLookup>;
  apps: Record<string, NameLookup>;
}

/** Environment settings no policy declares, spelled as GitHub's endpoint takes them. */
export interface EnvironmentProtection {
  wait_timer: number;
  prevent_self_review: boolean;
  /** `null` when every branch may deploy. */
  deployment_branch_policy: {
    protected_branches: boolean;
    custom_branch_policies: boolean;
  } | null;
}

/** Whether Actions runs, and what it may run, as GitHub answers it. */
export interface ExistingActionsPermissions {
  enabled: boolean;
  /** Absent while Actions is disabled. */
  allowed_actions?: AllowedActions;
  sha_pinning_required?: boolean;
}

/** What is let through while `allowed_actions` is `selected`. */
export interface ExistingSelectedActions {
  github_owned_allowed?: boolean;
  verified_allowed?: boolean;
  patterns_allowed?: string[];
}

/** The defaults of the workflow token. */
export interface ExistingWorkflowPermissions {
  default_workflow_permissions: WorkflowTokenPermission;
  can_approve_pull_request_reviews: boolean;
}

/** Who outside a private repository may use its actions and workflows. */
export interface ExistingActionsAccess {
  access_level: ActionsAccessLevel;
}

/** Which pull requests from forks wait for approval. */
export interface ExistingForkApproval {
  approval_policy: ForkApprovalPolicy;
}

/** What pull requests from forks of a private repository may do. */
export interface ExistingPrivateForkWorkflows {
  run_workflows_from_fork_pull_requests: boolean;
  send_write_tokens_to_workflows: boolean;
  send_secrets_and_variables: boolean;
  require_approval_for_fork_pr_workflows: boolean;
}

/** How long artifacts and logs are kept, and the longest that may be asked for. */
export interface ExistingArtifactRetention {
  days: number;
  maximum_allowed_days: number;
}

/** How long a cache is kept. */
export interface ExistingCacheRetention {
  max_cache_retention_days?: number;
}

/** How much cache is kept. */
export interface ExistingCacheStorage {
  max_cache_size_gb?: number;
}

/** The subject claim of the OpenID Connect token. */
export interface ExistingOidcSubject {
  use_default: boolean;
  include_claim_keys?: string[];
  use_immutable_subject?: boolean;
}

/** A configuration variable. */
export interface ExistingVariable {
  name: string;
  value: string;
}

/** What GitHub tells of a secret. It never tells its value. */
export interface ExistingSecret {
  name: string;
  /** When its value was last set, as GitHub writes it. */
  updated_at: string;
}

/** A label as it exists on GitHub right now. */
export interface ExistingLabel {
  name: string;
  /** Six lower-case hex digits, without a leading `#`, as GitHub stores it. */
  color: string;
  description: string | null;
  /** Whether GitHub created it with the repository rather than a person. */
  default: boolean;
}

/** A milestone as it exists on GitHub right now. */
export interface ExistingMilestone {
  /** GitHub addresses a milestone by this, not by its title. */
  number: number;
  title: string;
  description: string | null;
  state: 'open' | 'closed';
  /** The due date as a calendar day, with the time GitHub chose discarded. */
  due?: string;
}

/**
 * A custom property definition as the organization holds it right now.
 *
 * Read in full even though a policy rarely states all of it. GitHub does not
 * document what writing a definition does with an omitted field, so the fields
 * nobody declared are sent back with the ones that were.
 */
export interface ExistingProperty {
  name: string;
  value_type: PropertyValueType;
  description: string | null;
  required: boolean;
  default_value: PropertyValue | null;
  allowed_values: string[] | null;
  values_editable_by: PropertyEditors | null;
  require_explicit_values: boolean;
  /** Pattern a value of a `string` property has to match. No policy key declares it. */
  regex?: string;
  /**
   * Where the definition comes from. An organization can see the properties
   * its enterprise defines and cannot change them, and nothing else in the
   * payload distinguishes one of those from its own.
   */
  source_type: 'organization' | 'enterprise';
}

/**
 * A team as it exists on GitHub right now.
 *
 * `parent` is the parent's slug rather than its id: GitHub's team endpoints
 * accept a parent by slug, so nothing here has to be resolved to a number
 * before it can be sent — unlike a ruleset's bypass actors.
 */
export interface ExistingTeam {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  privacy: 'secret' | 'closed';
  /** Whether members are notified when the team is mentioned. */
  notifications: boolean;
  parent: string | null;
  /** Who is on it, gathered only when a policy asks about membership. */
  members?: TeamMembers;
}

/**
 * Who is on a team, with the people who have been asked kept apart from the
 * people who have answered.
 *
 * Adding someone who is not yet an organization member sends them an email
 * invitation, and the membership stays `pending` until they accept. Reading
 * only the active side would see the same person missing on every run and
 * invite them again on every run.
 */
export interface TeamMembers {
  /** Role by login, for people who are on the team now. */
  active: Record<string, TeamRole>;
  /**
   * Role by login, for invitations sent and not yet accepted.
   *
   * The invitation listing cannot answer this on its own: the `role` it
   * carries is the organization invitation role, not the team one, which is
   * why the team role is asked for per pending person instead of assumed.
   */
  pending: Record<string, TeamRole>;
}

/**
 * An organization role as it stands, with who holds it.
 *
 * The id is kept because the assignment endpoints take one, and unlike a
 * ruleset's repository roles there is a listing that maps the name to it — so
 * a configuration can say the name and octoform can still send the number.
 */
export interface ExistingRole {
  id: number;
  name: string;
  /** Where the role came from: the organization, its enterprise, or GitHub. */
  source: 'Organization' | 'Enterprise' | 'Predefined';
  /** Logins holding it directly, absent when they could not be read. */
  users?: string[];
  /** Team slugs holding it directly, absent when they could not be read. */
  teams?: string[];
  /** Logins holding it only through a team. */
  indirect?: string[];
  /**
   * Whether the running account is a member of each team in `teams`, gathered
   * only when a planned change could take the role from it. A team that is
   * absent could not be read.
   */
  actorTeams?: Record<string, boolean>;
  /**
   * Whether the running account owns the organization, gathered only when a
   * planned change would otherwise be refused.
   */
  actorOwner?: boolean;
}

/**
 * Whether the running account keeps its admin access to a repository without a
 * team: `needed` when it would not, `spare` when it would, `unread` when that
 * could not be told.
 */
export type TeamReach = 'needed' | 'spare' | 'unread';

/** What a seed file holds: its size in bytes and the SHA-256 of them. */
export interface SeedFile {
  size: number;
  sha256: string;
}

/** A code security configuration as GitHub lists it. */
export interface ExistingSecurityConfiguration {
  id: number;
  name: string;
  target_type: 'global' | 'organization' | 'enterprise';
  /** The description, enforcement and settings it answered with. */
  held: Record<string, unknown>;
}

/** A repository associated with a configuration, and how far that has come. */
export interface ExistingSecurityAttachment {
  id: number;
  name: string;
  status: string;
}

/** The immutable releases policy of an organization. */
export interface ExistingImmutableReleases {
  enforced_repositories: 'all' | 'none' | 'selected';
  repositories?: ExistingRepositoryRef[];
}

/** The stored setting of one secret pattern. */
export interface ExistingPatternOverride {
  setting?: 'enabled' | 'disabled' | 'not-set';
  /** The version of a custom pattern. */
  version?: string;
}

/** The push protection settings of the secret patterns, by token type. */
export interface ExistingPushPatterns {
  version: string | null;
  provider: Record<string, ExistingPatternOverride>;
  custom: Record<string, ExistingPatternOverride>;
}

/**
 * The organization itself as it stands, gathered before anything is planned.
 *
 * Each field is absent when it could not be read, and an absent field blocks
 * rather than being treated as empty: writing an organization setting over
 * settings nobody managed to read is the one thing worse than not writing it.
 */
export interface OrganizationState {
  /** Why a part could not be read, when a request said so. */
  readFailures?: ReadFailures;
  /** What each Actions endpoint answered, by the name of the endpoint. */
  actionsEndpoints?: Record<string, Record<string, unknown>>;
  /** The repositories selected for Actions, by the policy path that lists them. */
  actionsRepositories?: Record<string, ExistingRepositoryRef[]>;
  /** The custom properties added to the OpenID Connect token. */
  actionsOidcProperties?: ExistingOidcProperty[];
  actionsRunnerGroups?: ExistingRunnerGroup[];
  actionsVariables?: ExistingOrganizationVariable[];
  actionsSecrets?: ExistingOrganizationSecret[];
  /** What declared repository names resolved to, by the name in lower case. */
  actionsRepositoryIds?: Record<string, NameLookup>;
  organizationWebhooks?: ExistingWebhook[];
  securityConfigurations?: ExistingSecurityConfiguration[];
  /** Which new repositories each default configuration gets, by its id. */
  securityDefaults?: Record<string, 'all' | 'public' | 'private_and_internal'>;
  /** The repositories associated with each configuration, by its id. */
  securityAttachments?: Record<string, ExistingSecurityAttachment[]>;
  /** What the repository names of the security policy resolved to. */
  securityRepositoryIds?: Record<string, NameLookup>;
  immutableReleases?: ExistingImmutableReleases;
  pushPatterns?: ExistingPushPatterns;
  securityAiScan?: ExistingAiScan;
  dependabotAccess?: ExistingDependabotAccess;
  dependabotSecrets?: ExistingOrganizationSecret[];
  /** What the repository names of the Dependabot policy resolved to. */
  dependabotRepositoryIds?: Record<string, NameLookup>;
  codespacesSecrets?: ExistingOrganizationSecret[];
  /** What the repository names of the Codespaces secrets resolved to. */
  codespacesRepositoryIds?: Record<string, NameLookup>;
  copilotDefaultEffort?: ExistingCopilotDefaultEffort;
  copilotRunner?: ExistingCopilotRunner;
  /** `false` when GitHub does not offer the cap. */
  pullRequestCap?: ExistingPullRequestCap | false;
  /** Scalar settings, keyed the way a change names them. */
  settings?: Record<string, SettingValue>;
  /** Custom property definitions, by name. */
  properties?: Record<string, ExistingProperty>;
  /** Rulesets the organization applies to its repositories. */
  rulesets?: ExistingRuleset[];
  /** Actions policies of the organization that a policy declares. */
  workflowPolicies?: ExistingActionsPolicy[];
  /** What the declared actors of Actions policies resolved to. */
  workflowPolicyActors?: Resolution;
  /**
   * Teams, by slug.
   *
   * Only the teams the token can see. GitHub's listing is what is "visible to
   * the authenticated user", so a secret team a token cannot see is absent
   * rather than reported — which is why a create that collides with one is
   * reported as the failure it is instead of being retried.
   */
  teams?: Record<string, ExistingTeam>;
  /**
   * Logins of the organization owners, gathered only when a declared member is
   * reported as a maintainer.
   */
  owners?: string[];
  /** Organization roles, by name, with who holds each one. */
  roles?: Record<string, ExistingRole>;
  /** The names a ruleset has to send as numbers, already looked up. */
  resolved?: Resolution;
  /** Declared repository names that lead elsewhere now, with where each one does. */
  movedRepositories?: Record<string, string>;
}

/** A repository as a selection lists it. */
export interface ExistingRepositoryRef {
  id: number;
  name: string;
}

/** A custom property added to the OpenID Connect token. */
export interface ExistingOidcProperty {
  name: string;
  /** Whether an enterprise added it, which the organization cannot remove. */
  inherited: boolean;
}

/** A runner group as GitHub answers it. */
export interface ExistingRunnerGroup {
  id: number;
  name: string;
  visibility: string;
  default: boolean;
  inherited: boolean;
  allows_public_repositories: boolean;
  restricted_to_workflows: boolean;
  selected_workflows: string[];
  workflow_restrictions_read_only: boolean;
  network_configuration_id?: string;
  /** Read when the policy lists the repositories of a group that selects them. */
  repositories?: ExistingRepositoryRef[] | typeof UNREADABLE;
}

/** An organization variable as GitHub answers it. */
export interface ExistingOrganizationVariable extends ExistingVariable {
  visibility: string;
  /** Read when the policy lists the repositories of a variable that selects them. */
  repositories?: ExistingRepositoryRef[] | typeof UNREADABLE;
}

/** The request body of an autolink, which is also what is kept of a listed one. */
export interface AutolinkBody {
  key_prefix: string;
  url_template: string;
  is_alphanumeric?: boolean;
}

/** The request body of a deploy key, which is also what is kept of a listed one. */
export interface DeployKeyBody {
  title: string;
  key: string;
  read_only: boolean;
}

/** A stored entry GitHub cannot update. */
export interface StoredEntry<Body> {
  id: number;
  body: Body;
}

/** The options of the code scanning default setup as GitHub answers them. */
export interface ExistingCodeScanning {
  languages?: string[];
  /** Set while the first analysis runs, when GitHub does not list the languages yet. */
  languagesPending?: true;
  query_suite?: 'default' | 'extended';
  threat_model?: 'remote' | 'remote_and_local';
  runner_type?: 'standard' | 'labeled';
  runner_label?: string;
}

/** The Dependabot runner of a repository as GitHub answers it. */
export interface ExistingDependabotRunner {
  type: 'standard' | 'labeled';
  label?: string;
  group?: string;
  /** Set when GitHub Actions is off, read only when labeled runners are wanted. */
  actionsDisabled?: true;
}

/**
 * The AI scans as GitHub answers them. A scan the answer does not carry is left
 * out. An organization has no scheduled one.
 */
export interface ExistingAiScan {
  pull_requests?: boolean;
  repository?: boolean;
  scheduled?: boolean;
  /** Why GitHub does not serve the feature, when it answered 403 or 404. */
  refused?: ReadFailure;
}

/** A reviewer of the push protection bypass, as GitHub names one. */
export interface BypassReviewer {
  reviewer_id: number;
  reviewer_type: 'TEAM' | 'ROLE';
  mode: 'ALWAYS' | 'EXEMPT';
}

/** The declared reviewers that were looked up, and the names of the roles. */
export interface BypassReviewerLookup {
  /** By `team:<slug>` or `role:<name>`, `null` for one that does not exist. */
  ids: Record<string, number | null>;
  /** Role names by id. */
  roles: Record<string, string>;
}

/** The Copilot code review settings of a repository as GitHub answers them. */
export interface ExistingCopilotCodeReview {
  /** `configured` is `null` when the effort is inherited. */
  review_effort: { configured: string | null; effective: string };
  available_review_efforts: string[];
  severity_filter: CopilotSeverityFilter;
  custom_instructions_enabled: boolean;
  mcp_enabled: boolean;
  cross_repo_context_enabled: boolean;
}

/** The default review effort of an organization as GitHub answers it. */
export interface ExistingCopilotDefaultEffort {
  default_review_effort: {
    /** `null` when the effort is inherited. */
    configured: string | null;
    effective: string;
    editable: boolean;
    managed_by: 'enterprise' | 'organization';
  };
  available_review_efforts: string[];
}

/** The review runner of an organization as GitHub answers it. */
export interface ExistingCopilotRunner {
  runner_type: 'standard' | 'labeled';
  runner_labels: string[];
  runner_group_name: string | null;
  allow_repository_customization: boolean;
  /** `coding_agent` when the values are those of the coding agent, inherited. */
  configured_by: 'code_review' | 'coding_agent';
}

/** The pull request creation cap as GitHub answers it. */
export interface ExistingPullRequestCap {
  enabled: boolean;
  max_open_pull_requests: number;
  include_drafts: boolean;
}

/** The Pages site of a repository as GitHub answers it. */
export interface ExistingPages {
  build_type?: 'legacy' | 'workflow';
  source?: { branch: string; path: string };
  cname: string | null;
  https_enforced?: boolean;
  /** The state of the certificate of the domain. */
  certificate?: string;
}

/** A webhook as GitHub answers it, without the mask of its secret. */
export interface ExistingWebhook {
  id: number;
  url: string;
  events: string[];
  active: boolean;
  content_type: string;
  insecure_ssl: boolean;
  has_secret: boolean;
  /** When anything of the hook last changed. */
  updated_at: string;
}

/** What Dependabot may read of an organization's repositories. */
export interface ExistingDependabotAccess {
  default_level: 'public' | 'internal' | null;
  /** Absent when GitHub answered without the list. */
  repositories?: ExistingRepositoryRef[];
}

/** An organization secret as GitHub answers it. */
export interface ExistingOrganizationSecret extends ExistingSecret {
  visibility: string;
  /** Read when the secret selects repositories and the policy keeps a selection. */
  repositories?: ExistingRepositoryRef[] | typeof UNREADABLE;
}

/** Where an organization keeps one kind of secret. */
export interface OrganizationSecretStore {
  /** The route of the collection, under `/orgs/{org}`. */
  path: string;
  /** The plan key a secret's name follows. */
  prefix: string;
}

/** What a change of an organization secret carries. */
export type OrganizationSecretPayload =
  | {
      kind: 'secret';
      name: string;
      /** Absent for a removal. */
      visibility?: string;
      ids?: number[];
    }
  | { kind: 'secretRepositories'; name: string; ids: number[] };

/** A repository invitation that has been sent and not yet answered. */
export interface ExistingInvitation {
  id: number;
  /** The level the invitation offers, in octoform's canonical spelling. */
  level: string;
  /** Set when GitHub says it can no longer be accepted. */
  expired?: true;
}

/**
 * State that costs an extra request each, so it is only gathered when a policy
 * actually asks about it.
 *
 * Every field distinguishes "not gathered, or could not be read" (undefined)
 * from "gathered, and there is nothing" (an empty array or map). Collapsing
 * the two would make `plan` offer to create things it simply failed to look at.
 */
export interface RepoStructure {
  /** Why a part could not be read, when a request said so. */
  readFailures?: ReadFailures;
  actionsPermissions?: ExistingActionsPermissions;
  /** Read only while `allowed_actions` is `selected`. */
  actionsSelected?: ExistingSelectedActions;
  actionsWorkflow?: ExistingWorkflowPermissions;
  actionsAccess?: ExistingActionsAccess;
  actionsForkApproval?: ExistingForkApproval;
  actionsForkPrivate?: ExistingPrivateForkWorkflows;
  actionsRetention?: ExistingArtifactRetention;
  actionsCacheRetention?: ExistingCacheRetention;
  actionsCacheStorage?: ExistingCacheStorage;
  actionsOidc?: ExistingOidcSubject;
  actionsVariables?: ExistingVariable[];
  actionsSecrets?: ExistingSecret[];
  dependabotSecrets?: ExistingSecret[];
  codespacesSecrets?: ExistingSecret[];
  copilotCodeReview?: ExistingCopilotCodeReview;
  /** `false` when GitHub does not offer the cap. */
  pullRequestCap?: ExistingPullRequestCap | false;
  /** The logins the cap does not apply to, `false` when GitHub does not offer the list. */
  pullRequestCapBypass?: string[] | false;
  webhooks?: ExistingWebhook[];
  autolinks?: Array<StoredEntry<AutolinkBody>>;
  deployKeys?: Array<StoredEntry<DeployKeyBody>>;
  /** `false` when the repository has no site. */
  pages?: ExistingPages | false;
  bypassReviewerLookup?: BypassReviewerLookup;
  /** Environments that exist, each with its current required reviewers. */
  environments?: ExistingEnvironment[];
  /** What the declared names of reviewers and protection apps resolved to. */
  environmentReferences?: EnvironmentReferences;
  rulesets?: ExistingRuleset[];
  /** Actions policies of the repository that a policy declares. */
  workflowPolicies?: ExistingActionsPolicy[];
  /** What the declared actors of Actions policies resolved to. */
  workflowPolicyActors?: Resolution;
  /**
   * Classic protection by branch, for the branches a policy names. `null` is a
   * branch that exists with no protection on it, which is a different answer
   * from the whole map being absent because a read failed.
   */
  branchProtection?: Record<string, ExistingBranchProtection | null>;
  /**
   * Direct collaborators by login, with the level each one holds.
   *
   * Direct only. The unfiltered listing also returns everyone who reaches the
   * repository through a team or the organization's base permission, and
   * reconciling against that would offer to revoke grants that were never made
   * here — GitHub would accept the request and nothing would change.
   */
  collaborators?: Record<string, string | typeof UNREADABLE>;
  /**
   * Invitations still waiting to be accepted, by login.
   *
   * Adding a collaborator who is not one yet creates an invitation rather than
   * access. Without reading these, every run would see the same missing
   * collaborator and send the same invitation again.
   */
  invitations?: Record<string, ExistingInvitation>;
  /** Teams granted access to this repository, with the level each one holds. */
  teamAccess?: Record<string, string | typeof UNREADABLE>;
  /**
   * For each team whose level in {@link RepoStructure.teamAccess} does not come
   * from a grant on this repository, where it comes from, by slug. Such a level
   * cannot be removed or lowered here.
   */
  inheritedTeamAccess?: Record<string, 'organization' | 'enterprise'>;
  /**
   * What the running account would lose with each team, by slug, for the teams
   * a policy removes or lowers from admin.
   */
  teamReach?: Record<string, TeamReach>;
  /** Every label the repository has, by name. */
  labels?: Record<string, ExistingLabel>;
  /**
   * Every milestone the repository has, by title, open and closed alike.
   *
   * The listing endpoint returns only open ones unless asked otherwise, and a
   * closed milestone read as missing would be created again on every run —
   * GitHub does not refuse a second milestone with the same title.
   */
  milestones?: Record<string, ExistingMilestone>;
  /**
   * Custom property values that are set on the repository, by property name.
   * A property the organization defines but nobody has set is simply absent.
   */
  propertyValues?: Record<string, string | string[]>;
  /** Existence state by path for the paths named by a `files` policy. */
  files?: Record<string, boolean>;
  /**
   * The local files that would be seeded, by the path they are read from. A
   * file that could not be read is absent.
   */
  seedFiles?: Record<string, SeedFile>;
  /** Existence state by branch for the branches named by `ensure_branches`. */
  branches?: Record<string, boolean>;
  /**
   * Workflow files that mention the current default branch by name. Renaming
   * the branch does not rewrite these, so they are the collateral damage of a
   * rename and have to be named before it happens, not discovered after.
   */
  workflowsNamingDefaultBranch?: string[];
  /**
   * Workflow files that upload code scanning results themselves. GitHub
   * refuses those uploads while the code scanning default setup is
   * configured, so enabling it disables them — silently, from the
   * repository's point of view.
   *
   * Read only when a policy would turn the default setup on, and `undefined`
   * when the workflows could not be read at all, which is not the same as
   * none existing.
   */
  workflowsUploadingCodeScanning?: string[];
  /**
   * Every name a ruleset policy has to send as a number, looked up once.
   *
   * Resolved while reading rather than while applying, so a team nobody can
   * find is a blocked change in the plan instead of an exception halfway
   * through writing one.
   */
  resolved?: Resolution;
  /** Declared repository names that lead elsewhere now, with where each one does. */
  movedRepositories?: Record<string, string>;
}

/**
 * Everything `plan` needs to compare against a policy. Some of it comes from
 * the repository object and some from endpoints of its own, so it is gathered
 * separately from the cheap inventory `audit` runs on.
 */
export interface RepoDetail extends RepoState {
  settings: Record<string, SettingValue>;
  /** Why a setting could not be read, by key, when the cause is known. */
  readFailures?: ReadFailures;
  /**
   * GitHub's node identity for the repository, which its GraphQL mutations
   * address it by instead of by owner and name.
   *
   * Read only when a policy manages a setting that has to be changed that way,
   * and absent when that read failed — in which case the change is blocked
   * rather than sent against an identity octoform does not have.
   */
  nodeId?: string;
  /**
   * Settings the owner enforces across its repositories, keyed the same way as
   * {@link RepoDetail.settings}, with the reason a repository cannot override
   * them.
   *
   * Readable but not writable, which is why this is not `UNREADABLE`: the
   * current value is known, it simply cannot be changed from here. Knowing that
   * up front is what turns a failed request into a reported one.
   */
  enforced?: Record<string, string>;
  /** The options of a configured code scanning default setup. */
  codeScanning?: ExistingCodeScanning;
  /** The Dependabot runner, read only when the policy declares it. */
  dependabotRunner?: ExistingDependabotRunner;
  /** The AI scans, read only when the policy declares them. */
  aiScan?: ExistingAiScan;
  /** Who may review a request to bypass push protection, when GitHub says. */
  bypassReviewers?: BypassReviewer[];
  structure?: RepoStructure;
}

/**
 * What kind of operation a change represents against GitHub's own model.
 * Granting and revoking access are `attach` and `detach`: the collaborator and
 * the team both exist either way, and what changes is whether they are linked
 * to this repository. `delete` is for a collection entry the policy asks to
 * stop existing, which no other change does.
 */
export type OperationKind = 'create' | 'update' | 'attach' | 'detach' | 'delete';

/**
 * How much scrutiny a change deserves before it is applied, matching the
 * confirmation levels in the security model: normal metadata, a setting that
 * affects access or merge safety, an irreversible removal, or one with a
 * billing consequence. Revoking a grant is the first `destructive` change
 * octoform produces; nothing it manages today has a `cost`.
 */
export type Risk = 'normal' | 'sensitive' | 'destructive' | 'cost';

/** One difference between what is declared and what the repository has. */
export interface Change {
  /**
   * Stable across two runs that plan the same change, so a result can be
   * correlated with the operation that produced it across output formats and
   * across the gap between `plan` and a later `apply`. Never used as API
   * identity — it addresses a change in octoform's own model, not a GitHub
   * object.
   */
  id: string;
  /** The GitHub login this change belongs to. */
  owner: string;
  /**
   * The repository this change belongs to, absent when it belongs to the
   * owner itself. An organization setting has no repository to name, and
   * inventing one would make it sort and group as though it did.
   */
  repo?: string;
  /** Dotted path of the setting, e.g. "merge.delete_branch_on_merge". */
  key: string;
  operation: OperationKind;
  risk: Risk;
  /**
   * Other operations' {@link Change.id} values this one cannot be applied
   * before, so that a change whose prerequisite failed is not attempted
   * against state its prerequisite was supposed to have produced.
   */
  prerequisites: string[];
  from: unknown;
  to: unknown;
  /**
   * The environment variable whose value the change sends. A change that
   * carries it cannot be applied where the variable is missing or empty. The
   * value itself is never part of a change.
   */
  valueFrom?: string;
  /** Set when the change cannot be applied; explains why, in plain words. */
  blocked?: string;
  /** Present exactly when {@link Change.blocked} is. */
  blockedCode?: BlockedCode;
  /**
   * Set when the change will be applied but has a consequence the operator
   * should know about first. Distinct from `blocked`: this one still happens.
   */
  warning?: string;
  /** Present exactly when {@link Change.warning} is. */
  warningCode?: WarningCode;
  /**
   * What `apply` needs to carry the change out, for the changes whose `to` is
   * a sentence meant for a human rather than a value an endpoint accepts. A
   * ruleset reads as "v*.x, 1 approval" in the report; the API wants the
   * policy object it came from.
   */
  payload?: unknown;
}
