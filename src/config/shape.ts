/**
 * The authored configuration shape, declared once as data.
 *
 * Two things need to agree about that shape and used to be written twice: the
 * loader, which has to reject a misspelled key and say where it was, and the
 * documentation, which has to state whether a narrower layer adds to a
 * collection or replaces it. Declaring it here makes the loader and the
 * generated reference read from the same description, and a test holds this
 * description to the published JSON Schema so neither can drift.
 */

import type { Field, MergeSemantics, ObjectShape, SemanticsEntry } from '../types/shape.js';

const scalar: Field = { shape: { kind: 'scalar' }, merge: 'scalar' };
const toggle: Field = { shape: { kind: 'scalar', type: 'boolean' }, merge: 'scalar' };
const count: Field = { shape: { kind: 'scalar', type: 'integer', minimum: 1 }, merge: 'scalar' };
const scalarList: Field = { shape: { kind: 'scalar-list' }, merge: 'replace' };

/** A scalar restricted to a closed set of values, listed as GitHub spells them. */
function enumeration(...values: readonly string[]): Field {
  return { shape: { kind: 'scalar', values }, merge: 'scalar' };
}

const freeMap: Field = {
  shape: { kind: 'map', of: () => ({ kind: 'any' }) },
  merge: 'merge-by-key',
};

function object(of: () => ObjectShape, merge: MergeSemantics = 'merge-by-key'): Field {
  return { shape: { kind: 'object', of }, merge };
}

function objectList(of: () => ObjectShape, merge: MergeSemantics = 'replace'): Field {
  return { shape: { kind: 'object-list', of }, merge };
}

const mapOfScalars: Field = {
  shape: { kind: 'map', of: () => ({ kind: 'scalar' }) },
  merge: 'merge-by-key',
};

function mapOfObjects(of: () => ObjectShape): Field {
  return { shape: { kind: 'map', of: () => ({ kind: 'object', of }) }, merge: 'merge-by-key' };
}

/** A map keyed by logins, team slugs or repository names. */
function keyedByName(field: Field): Field {
  return field.shape.kind === 'map'
    ? { ...field, shape: { ...field.shape, foldsCase: true } }
    : field;
}

const FEATURE_POLICY: ObjectShape = {
  name: 'FeaturePolicy',
  fields: {
    issues: scalar,
    wiki: scalar,
    projects: scalar,
    discussions: scalar,
    sponsorships: scalar,
    pull_requests: scalar,
  },
};

const MERGE_POLICY: ObjectShape = {
  name: 'MergePolicy',
  fields: {
    allow_squash: scalar,
    allow_merge_commit: scalar,
    allow_rebase: scalar,
    allow_auto_merge: scalar,
    allow_update_branch: scalar,
    delete_branch_on_merge: scalar,
    squash_title: enumeration('PR_TITLE', 'COMMIT_OR_PR_TITLE'),
    squash_message: enumeration('PR_BODY', 'COMMIT_MESSAGES', 'BLANK'),
    merge_commit_title: enumeration('PR_TITLE', 'MERGE_MESSAGE'),
    merge_commit_message: enumeration('PR_BODY', 'PR_TITLE', 'BLANK'),
  },
};

const CODE_SCANNING_LANGUAGES: readonly unknown[] = [
  'actions',
  'c-cpp',
  'csharp',
  'go',
  'java-kotlin',
  'javascript-typescript',
  'python',
  'ruby',
  'swift',
];

const CODE_SCANNING_RUNNER_POLICY: ObjectShape = {
  name: 'CodeScanningRunnerPolicy',
  fields: { type: enumeration('standard', 'labeled'), label: scalar },
  problem: ({ type, label }) => {
    if (typeof type !== 'string') return 'needs a "type"';
    const labeled = typeof label === 'string' && label !== '';
    if (type === 'labeled') return labeled ? undefined : 'needs a "label" written as text';
    return label === undefined || label === null
      ? undefined
      : 'takes a "label" only with "type: labeled"';
  },
};

const CODE_SCANNING_POLICY: ObjectShape = {
  name: 'CodeScanningPolicy',
  fields: {
    languages: scalarList,
    query_suite: enumeration('default', 'extended'),
    threat_model: enumeration('remote', 'remote_and_local'),
    runner: object(() => CODE_SCANNING_RUNNER_POLICY, 'replace'),
  },
  problem: ({ languages }) => {
    if (!Array.isArray(languages)) return undefined;
    return languages.length > 0 && languages.every((one) => CODE_SCANNING_LANGUAGES.includes(one))
      ? undefined
      : `needs "languages" that lists some of ${CODE_SCANNING_LANGUAGES.join(', ')}`;
  },
};

const BYPASS_REVIEWER_POLICY: ObjectShape = {
  name: 'BypassReviewerPolicy',
  fields: { team: scalar, role: scalar, mode: enumeration('always', 'exempt') },
  problem: ({ team, role }) => {
    const named = [team, role].filter((value) => value !== undefined && value !== null);
    return named.length === 1 && typeof named[0] === 'string' && named[0] !== ''
      ? undefined
      : 'needs a "team" or a "role", one of the two, written as text';
  },
};

const SECURITY_POLICY: ObjectShape = {
  name: 'SecurityPolicy',
  fields: {
    vulnerability_alerts: scalar,
    automated_security_fixes: scalar,
    private_vulnerability_reporting: scalar,
    secret_scanning: scalar,
    secret_scanning_push_protection: scalar,
    code_scanning_default_setup: scalar,
    immutable_releases: scalar,
    code_scanning: object(() => CODE_SCANNING_POLICY),
    code_security: toggle,
    advanced_security: toggle,
    secret_scanning_non_provider_patterns: toggle,
    secret_scanning_ai_detection: toggle,
    secret_scanning_delegated_alert_dismissal: toggle,
    secret_scanning_delegated_bypass: toggle,
    secret_scanning_bypass_reviewers: objectList(() => BYPASS_REVIEWER_POLICY),
  },
};

const REPO_POLICY: ObjectShape = {
  name: 'RepoPolicy',
  fields: {
    description: scalar,
    homepage: scalar,
    topics: scalarList,
    allow_forking: scalar,
    web_commit_signoff_required: scalar,
    issue_creation: enumeration('ALL', 'COLLABORATORS_ONLY'),
    pull_request_creation: enumeration('ALL', 'COLLABORATORS_ONLY'),
    visibility: enumeration('public', 'private'),
    archived: scalar,
    template: scalar,
    name: scalar,
    rename_from: scalarList,
  },
};

const DEFAULT_BRANCH_POLICY: ObjectShape = {
  name: 'DefaultBranchPolicy',
  fields: { name: scalar, rename_from: scalarList },
};

const PATTERN_RULE: ObjectShape = {
  name: 'PatternRule',
  fields: {
    operator: enumeration('starts_with', 'ends_with', 'contains', 'regex'),
    pattern: scalar,
    negate: scalar,
    name: scalar,
  },
};

const CODE_SCANNING_RULE: ObjectShape = {
  name: 'CodeScanningRule',
  fields: {
    tool: scalar,
    alerts_threshold: enumeration('none', 'errors', 'errors_and_warnings', 'all'),
    security_alerts_threshold: enumeration(
      'none',
      'critical',
      'high_or_higher',
      'medium_or_higher',
      'all',
    ),
  },
};

const MERGE_QUEUE_RULE: ObjectShape = {
  name: 'MergeQueueRule',
  fields: {
    merge_method: enumeration('MERGE', 'SQUASH', 'REBASE'),
    grouping_strategy: enumeration('ALLGREEN', 'HEADGREEN'),
    max_entries_to_build: scalar,
    max_entries_to_merge: scalar,
    min_entries_to_merge: scalar,
    min_entries_to_merge_wait_minutes: scalar,
    check_response_timeout_minutes: scalar,
  },
};

const COPILOT_CODE_REVIEW_RULE: ObjectShape = {
  name: 'CopilotCodeReviewRule',
  fields: { review_draft_pull_requests: scalar, review_on_push: scalar },
};

/** Every rule a ruleset can carry, flattened as {@link RuleSettings} declares. */
const RULE_SETTINGS: Readonly<Record<string, Field>> = {
  require_pull_request: scalar,
  required_approvals: scalar,
  dismiss_stale_reviews: scalar,
  require_code_owner_review: scalar,
  require_last_push_approval: scalar,
  require_thread_resolution: scalar,
  allowed_merge_methods: scalarList,
  required_checks: scalarList,
  strict_required_checks: scalar,
  checks_not_enforced_on_create: scalar,
  required_deployments: scalarList,
  block_creation: scalar,
  block_update: scalar,
  allow_fetch_and_merge: scalar,
  block_deletion: scalar,
  block_force_push: scalar,
  require_linear_history: scalar,
  require_signatures: scalar,
  merge_queue: object(() => MERGE_QUEUE_RULE),
  required_code_scanning: objectList(() => CODE_SCANNING_RULE),
  require_license_compliance_scanning: scalar,
  copilot_code_review: object(() => COPILOT_CODE_REVIEW_RULE),
  commit_message_pattern: object(() => PATTERN_RULE),
  commit_author_email_pattern: object(() => PATTERN_RULE),
  committer_email_pattern: object(() => PATTERN_RULE),
  branch_name_pattern: object(() => PATTERN_RULE),
  tag_name_pattern: object(() => PATTERN_RULE),
  restricted_file_paths: scalarList,
  restricted_file_extensions: scalarList,
  max_file_size: scalar,
  max_file_path_length: scalar,
  required_workflows: objectList(() => WORKFLOW_REQUIREMENT),
  workflows_not_enforced_on_create: scalar,
};

const WORKFLOW_REQUIREMENT: ObjectShape = {
  name: 'WorkflowRequirement',
  fields: {
    path: scalar,
    repository: { shape: { kind: 'scalar', form: 'owner/name' }, merge: 'scalar' },
    repository_id: scalar,
    ref: scalar,
    sha: scalar,
  },
};

const RULESET_BYPASS: ObjectShape = {
  name: 'RulesetBypass',
  fields: {
    mode: enumeration('always', 'pull_request', 'exempt'),
    users: scalarList,
    teams: scalarList,
    apps: scalarList,
    roles: scalarList,
    deploy_keys: scalar,
    organization_admins: scalar,
  },
};

const RULESET_POLICY: ObjectShape = {
  name: 'RulesetPolicy',
  fields: {
    name: scalar,
    target_branches: scalarList,
    target_tags: scalarList,
    target_pushes: scalar,
    exclude: scalarList,
    enforcement: enumeration('active', 'evaluate', 'disabled'),
    bypass: objectList(() => RULESET_BYPASS),
    ...RULE_SETTINGS,
  },
};

const BRANCH_RESTRICTIONS: ObjectShape = {
  name: 'BranchRestrictions',
  fields: { users: scalarList, teams: scalarList, apps: scalarList },
};

const BRANCH_PROTECTION_POLICY: ObjectShape = {
  name: 'BranchProtectionPolicy',
  fields: {
    branch: scalar,
    required_checks: scalarList,
    strict_required_checks: scalar,
    enforce_admins: scalar,
    require_pull_request: scalar,
    required_approvals: scalar,
    dismiss_stale_reviews: scalar,
    require_code_owner_review: scalar,
    require_last_push_approval: scalar,
    dismissal_restrictions: object(() => BRANCH_RESTRICTIONS),
    bypass_pull_request_allowances: object(() => BRANCH_RESTRICTIONS),
    restrict_pushes: object(() => BRANCH_RESTRICTIONS),
    require_linear_history: scalar,
    allow_force_pushes: scalar,
    allow_deletions: scalar,
    block_creations: scalar,
    require_conversation_resolution: scalar,
    lock_branch: scalar,
    allow_fork_syncing: scalar,
    require_signatures: scalar,
  },
};

const ACCESS_POLICY: ObjectShape = {
  name: 'AccessPolicy',
  fields: { users: keyedByName(mapOfScalars), teams: keyedByName(mapOfScalars) },
};

const LABEL_POLICY: ObjectShape = {
  name: 'LabelPolicy',
  fields: {
    name: scalar,
    color: scalar,
    description: scalar,
    rename_from: scalarList,
    mode: enumeration('present', 'absent'),
  },
};

const MILESTONE_POLICY: ObjectShape = {
  name: 'MilestonePolicy',
  fields: {
    title: scalar,
    description: scalar,
    due: scalar,
    state: enumeration('open', 'closed'),
    rename_from: scalarList,
    mode: enumeration('present', 'absent'),
  },
};

const SELECTED_ACTIONS_POLICY: ObjectShape = {
  name: 'SelectedActionsPolicy',
  fields: { github_owned: toggle, verified: toggle, patterns: scalarList },
};

const WORKFLOW_PERMISSIONS_POLICY: ObjectShape = {
  name: 'WorkflowPermissionsPolicy',
  fields: { default: enumeration('read', 'write'), can_approve_pull_requests: toggle },
};

const PRIVATE_FORK_POLICY: ObjectShape = {
  name: 'PrivateForkPolicy',
  fields: {
    run_workflows: toggle,
    send_write_tokens: toggle,
    send_secrets_and_variables: toggle,
    require_approval: toggle,
  },
};

const FORK_PULL_REQUESTS_POLICY: ObjectShape = {
  name: 'ForkPullRequestsPolicy',
  fields: {
    approval: enumeration(
      'first_time_contributors_new_to_github',
      'first_time_contributors',
      'all_external_contributors',
    ),
    private: object(() => PRIVATE_FORK_POLICY),
  },
};

const ACTIONS_CACHE_POLICY: ObjectShape = {
  name: 'ActionsCachePolicy',
  fields: { retention_days: count, size_gb: count },
};

const OIDC_SUBJECT_POLICY: ObjectShape = {
  name: 'OidcSubjectPolicy',
  fields: { use_default: toggle, claims: scalarList, immutable: toggle },
};

/** What is wrong with the name of a variable or a secret. */
function nameProblem(name: string, kind: 'variable' | 'secret'): string | undefined {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !/^GITHUB_/i.test(name)) return undefined;
  return `is not a ${kind} name: use letters, digits and underscores, start with a letter or underscore, and not with GITHUB_`;
}

/** What is wrong with one declared variable. Its value is never repeated. */
function variableProblem(name: string, value: unknown): string | undefined {
  const misnamed = nameProblem(name, 'variable');
  if (misnamed !== undefined) return misnamed;
  const quoted = 'must be a string. Write it in quotes';
  if (typeof value === 'number' || typeof value === 'boolean') return quoted;
  if (typeof value === 'string') return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return 'must be a string or a mapping with "value" or "mode"';
  }
  const { value: held, mode, ...rest } = value as Record<string, unknown>;
  const unknown = Object.keys(rest)[0];
  if (unknown !== undefined) return `has an unknown key "${unknown}"`;
  if (mode !== undefined && mode !== 'present' && mode !== 'absent') {
    return 'has a "mode" that is not one of present, absent';
  }
  if (held !== undefined && held !== null && typeof held !== 'string') {
    return `has a "value" that ${quoted.replace('must be', 'is not')}`;
  }
  return mode === 'absent' || typeof held === 'string' ? undefined : 'needs a "value"';
}

const variables: Field = {
  shape: {
    kind: 'map',
    of: () => ({ kind: 'any' }),
    foldsCase: true,
    entryProblem: variableProblem,
  },
  merge: 'merge-by-key',
};

/**
 * The names an environment variable that holds a secret may have. The prefix is
 * the allowlist of what a configuration can send from the environment of a run.
 */
export const SECRET_SOURCE = /^OCTOFORM_SECRET_[A-Z0-9_]+$/;

const WRITTEN_INSTANT = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/;

/**
 * The moment `updated_since` names, in milliseconds since the epoch: midnight
 * UTC for `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SSZ`.
 *
 * @returns Nothing when the text has another form or is not a real date.
 */
export function instantOf(written: string): number | undefined {
  if (!WRITTEN_INSTANT.test(written)) return undefined;
  const full = written.length === 10 ? `${written}T00:00:00Z` : written;
  const instant = Date.parse(full);
  if (Number.isNaN(instant)) return undefined;
  return new Date(instant).toISOString() === full.replace('Z', '.000Z') ? instant : undefined;
}

const SECRET_FORM =
  'Write { from_env: OCTOFORM_SECRET_NAME }, adding updated_since: YYYY-MM-DD to send it again, or { mode: absent }';

/**
 * What is wrong with one declared secret. Nothing written in it is repeated:
 * a secret pasted in the wrong place must not reach a terminal or a log.
 */
function secretProblem(name: string, value: unknown): string | undefined {
  const misnamed = nameProblem(name, 'secret');
  if (misnamed !== undefined) return misnamed;
  const problem = secretSettingProblem(value);
  return problem === undefined ? undefined : `${problem}. ${SECRET_FORM}`;
}

const ORGANIZATION_SECRET_FORM =
  'Write { from_env: OCTOFORM_SECRET_NAME, visibility: all }, with repositories for visibility: selected, adding updated_since: YYYY-MM-DD to send it again, or { mode: absent }';

/** The rules of a secret, with who can use it. Nothing written in it is repeated. */
function organizationSecretProblem(name: string, value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return secretProblem(name, value);
  }
  const misnamed = nameProblem(name, 'secret');
  if (misnamed !== undefined) return misnamed;
  const { visibility, repositories, from_env, updated_since, mode, ...rest } = value as Record<
    string,
    unknown
  >;
  const written = (held: unknown): boolean => held !== undefined && held !== null;
  const problem =
    Object.keys(rest).length > 0
      ? 'has a key other than from_env, updated_since, visibility, repositories and mode'
      : mode === 'absent' && [visibility, repositories, from_env, updated_since].some(written)
        ? 'is removed with "mode: absent", which takes no other key'
        : (accessProblem(visibility, repositories) ??
          secretSettingProblem({ from_env, updated_since, mode }));
  return problem === undefined ? undefined : `${problem}. ${ORGANIZATION_SECRET_FORM}`;
}

function secretSettingProblem(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return 'must be a mapping, and never holds the value itself';
  }
  const {
    from_env: source,
    updated_since: since,
    mode,
    ...rest
  } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return 'has a key other than from_env, updated_since and mode';
  const written = (held: unknown): boolean => held !== undefined && held !== null;
  if (written(mode) && mode !== 'present' && mode !== 'absent') {
    return 'has a "mode" that is not one of present, absent';
  }
  if (mode === 'absent') {
    return written(source) || written(since)
      ? 'is removed with "mode: absent", which takes no "from_env" and no "updated_since"'
      : undefined;
  }
  if (!written(source)) return 'needs a "from_env"';
  if (typeof source !== 'string' || !SECRET_SOURCE.test(source)) {
    return 'has a "from_env" that is not a variable name starting with OCTOFORM_SECRET_, in capitals, digits and underscores';
  }
  return written(since) ? sinceProblem(since) : undefined;
}

function sinceProblem(since: unknown): string | undefined {
  const instant = typeof since === 'string' ? instantOf(since) : undefined;
  if (instant === undefined) {
    return 'has an "updated_since" that is not a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ';
  }
  return instant > Date.now() + 86_400_000
    ? 'has an "updated_since" more than a day ahead, which would send the value on every run until then'
    : undefined;
}

const secrets: Field = {
  shape: {
    kind: 'map',
    of: () => ({ kind: 'any' }),
    foldsCase: true,
    entryProblem: secretProblem,
  },
  merge: 'merge-by-key',
};

/** Why a written value cannot be the URL of a webhook. The URL is never repeated. */
export function urlProblem(written: unknown): string | undefined {
  if (typeof written !== 'string' || !/^https?:\/\//i.test(written)) {
    return 'an absolute http or https URL';
  }
  let url: URL;
  try {
    url = new URL(written);
  } catch {
    return 'an absolute http or https URL';
  }
  return url.username || url.password ? 'a URL without user information' : undefined;
}

function webhookProblem(hook: Readonly<Record<string, unknown>>): string | undefined {
  const written = (held: unknown): boolean => held !== undefined && held !== null;
  const { url, rename_from: former, events, mode } = hook;
  const address = urlProblem(url);
  if (address !== undefined) return `needs a "url" that is ${address}`;
  for (const old of (former as unknown[] | null | undefined) ?? []) {
    const problem = urlProblem(old);
    if (problem !== undefined) return `has a "rename_from" entry that is not ${problem}`;
  }
  if (mode === 'absent') {
    return Object.entries(hook).some(
      ([key, held]) => !['url', 'mode'].includes(key) && written(held),
    )
      ? 'is removed with "mode: absent", which takes only "url"'
      : undefined;
  }
  if (!written(events)) return undefined;
  const list = events as unknown[];
  if (list.length === 0 || !list.every((event) => typeof event === 'string' && event !== '')) {
    return 'has "events" that are not a list of at least one name';
  }
  if (new Set(list).size !== list.length) return 'names an event twice';
  return list.includes('*') && list.length > 1
    ? 'lists "*" among other "events"; it stands alone'
    : undefined;
}

const WEBHOOK_POLICY: ObjectShape = {
  name: 'WebhookPolicy',
  fields: {
    url: scalar,
    rename_from: scalarList,
    events: scalarList,
    active: toggle,
    content_type: enumeration('json', 'form'),
    insecure_ssl: toggle,
    secret: {
      shape: {
        kind: 'any',
        problem: (value) => {
          const problem = secretSettingProblem(value);
          return problem === undefined ? undefined : `${problem}. ${SECRET_FORM}`;
        },
      },
      merge: 'replace',
    },
    mode: enumeration('present', 'absent'),
  },
  problem: webhookProblem,
};

const written = (held: unknown): boolean => held !== undefined && held !== null;

/** The keys, other than the ones named, that an entry writes. */
const writtenBeside = (entry: Readonly<Record<string, unknown>>, ...names: string[]): boolean =>
  Object.entries(entry).some(([key, held]) => !names.includes(key) && written(held));

function autolinkProblem(autolink: Readonly<Record<string, unknown>>): string | undefined {
  const { prefix, url, mode } = autolink;
  if (typeof prefix !== 'string' || prefix === '') return 'needs a "prefix" written as text';
  if (mode === 'absent') {
    return writtenBeside(autolink, 'prefix', 'mode')
      ? 'is removed with "mode: absent", which takes only "prefix"'
      : undefined;
  }
  if (typeof url !== 'string' || !url.includes('<num>')) {
    return 'needs a "url" that holds <num>';
  }
  const address = urlProblem(url.replaceAll('<num>', '1'));
  return address === undefined ? undefined : `needs a "url" that is ${address}`;
}

const AUTOLINK_POLICY: ObjectShape = {
  name: 'AutolinkPolicy',
  fields: {
    prefix: scalar,
    url: scalar,
    alphanumeric: toggle,
    mode: enumeration('present', 'absent'),
  },
  problem: autolinkProblem,
};

const DEPLOY_KEY_TYPES: ReadonlySet<string> = new Set([
  'ssh-ed25519',
  'ssh-rsa',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'sk-ssh-ed25519@openssh.com',
  'sk-ecdsa-sha2-nistp256@openssh.com',
]);

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * The type and base64 material of one line of an SSH public key, whose material
 * starts by naming the same type.
 *
 * @returns Nothing when the text is not such a line.
 */
export function deployKeyParts(line: string): { type: string; material: string } | undefined {
  const text = line.trim();
  if (/[\r\n]/.test(text)) return undefined;
  const [type = '', material = ''] = text.split(/[ \t]+/);
  if (!DEPLOY_KEY_TYPES.has(type) || !BASE64.test(material)) return undefined;
  const bytes = atob(material);
  const length = [0, 1, 2, 3].reduce((held, at) => held * 256 + bytes.charCodeAt(at), 0);
  const named = bytes.slice(4, 4 + length);
  return length === type.length && named === type && bytes.length > 4 + length
    ? { type, material }
    : undefined;
}

const holdsPrivateKey = (value: unknown): boolean => {
  if (typeof value === 'string') return value.includes('PRIVATE KEY');
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some((entry) => entry.some(holdsPrivateKey));
};

/** What may not be repeated by the checks of the fields, which quote what is wrong. */
function deployKeyGuard(value: unknown): string | undefined {
  if (holdsPrivateKey(value)) {
    return 'holds a private key. It has been written in a file, so replace it, and declare only the public key here';
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { title: _, key: __, read_only: ___, mode, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return 'has a key other than title, key, read_only and mode';
  return written(mode) && mode !== 'present' && mode !== 'absent'
    ? 'has a "mode" that is not one of present, absent'
    : undefined;
}

function deployKeyProblem(entry: Readonly<Record<string, unknown>>): string | undefined {
  const { title, key, mode } = entry;
  if (typeof key !== 'string' || deployKeyParts(key) === undefined) {
    return 'needs a "key" that is one line of an SSH public key: its type, its base64 material and an optional comment';
  }
  if (mode === 'absent') {
    return writtenBeside(entry, 'key', 'mode')
      ? 'is removed with "mode: absent", which takes only "key"'
      : undefined;
  }
  return typeof title === 'string' && title !== '' ? undefined : 'needs a "title" written as text';
}

const DEPLOY_KEY_POLICY: ObjectShape = {
  name: 'DeployKeyPolicy',
  fields: {
    title: scalar,
    key: scalar,
    read_only: toggle,
    mode: enumeration('present', 'absent'),
  },
  guard: deployKeyGuard,
  problem: deployKeyProblem,
};

const HOST_NAME =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i;

const PAGES_SOURCE_POLICY: ObjectShape = {
  name: 'PagesSourcePolicy',
  fields: { branch: scalar, path: enumeration('/', '/docs') },
  problem: ({ branch }) =>
    written(branch) && (typeof branch !== 'string' || branch === '')
      ? 'needs a "branch" written as text'
      : undefined,
};

const PAGES_POLICY: ObjectShape = {
  name: 'PagesPolicy',
  fields: {
    build: enumeration('workflow', 'branch'),
    source: object(() => PAGES_SOURCE_POLICY, 'replace'),
    domain: scalar,
    https_enforced: toggle,
    mode: enumeration('present', 'absent'),
  },
  problem: ({ domain }) =>
    !written(domain) || domain === '' || (typeof domain === 'string' && HOST_NAME.test(domain))
      ? undefined
      : 'needs a "domain" that is a host name, such as docs.example.com, without a scheme, path or port',
};

const DEPLOYMENT_PATTERNS: ObjectShape = {
  name: 'DeploymentPatterns',
  fields: { branches: scalarList, tags: scalarList },
};

const ENVIRONMENT_POLICY: ObjectShape = {
  name: 'EnvironmentPolicy',
  fields: {
    name: scalar,
    reviewers: scalarList,
    team_reviewers: scalarList,
    prevent_self_review: toggle,
    wait_minutes: {
      shape: { kind: 'scalar', type: 'integer', minimum: 0, maximum: 43200 },
      merge: 'scalar',
    },
    deploy_from: {
      shape: {
        kind: 'value-or-object',
        values: ['any', 'protected_branches'],
        of: () => DEPLOYMENT_PATTERNS,
      },
      merge: 'scalar',
    },
    protection_apps: scalarList,
    variables,
    secrets,
    mode: enumeration('present', 'absent'),
  },
};

const DEPENDABOT_POLICY: ObjectShape = {
  name: 'DependabotPolicy',
  fields: { secrets },
};

const CODESPACES_POLICY: ObjectShape = {
  name: 'CodespacesPolicy',
  fields: { secrets },
};

const ACTIONS_POLICY: ObjectShape = {
  name: 'ActionsPolicy',
  fields: {
    enabled: toggle,
    allowed_actions: enumeration('all', 'local_only', 'selected'),
    selected_actions: object(() => SELECTED_ACTIONS_POLICY),
    sha_pinning_required: toggle,
    workflow_permissions: object(() => WORKFLOW_PERMISSIONS_POLICY),
    access_level: enumeration('none', 'user', 'organization'),
    fork_pull_requests: object(() => FORK_PULL_REQUESTS_POLICY),
    retention_days: count,
    cache: object(() => ACTIONS_CACHE_POLICY),
    oidc_subject: object(() => OIDC_SUBJECT_POLICY),
    variables,
    secrets,
  },
};

const FILE_POLICY: ObjectShape = {
  name: 'FilePolicy',
  fields: {
    path: scalar,
    from: scalar,
    mode: enumeration('create-if-missing'),
    message: scalar,
    branch: scalar,
  },
};

const COPILOT_CODE_REVIEW_POLICY: ObjectShape = {
  name: 'CopilotCodeReviewPolicy',
  fields: {
    effort: scalar,
    severity_filter: enumeration('no_filter', 'low', 'low_and_medium'),
    custom_instructions: toggle,
    mcp: toggle,
    cross_repo_context: toggle,
  },
};

const COPILOT_POLICY: ObjectShape = {
  name: 'CopilotPolicy',
  fields: { code_review: object(() => COPILOT_CODE_REVIEW_POLICY) },
};

const PULL_REQUEST_CAP_FIELDS = {
  enabled: toggle,
  max_open: {
    shape: { kind: 'scalar', type: 'integer', minimum: 1, maximum: 1000 },
    merge: 'scalar',
  },
  include_drafts: toggle,
} satisfies Record<string, Field>;

const REPOSITORY_PULL_REQUEST_CAP_POLICY: ObjectShape = {
  name: 'RepositoryPullRequestCapPolicy',
  fields: { ...PULL_REQUEST_CAP_FIELDS, bypass: scalarList },
  problem: ({ bypass }) =>
    Array.isArray(bypass) && bypass.length > 100
      ? 'lists more than 100 logins in "bypass", which is the most GitHub holds'
      : undefined,
};

const INTERACTIONS_POLICY: ObjectShape = {
  name: 'InteractionsPolicy',
  fields: { pull_request_cap: object(() => REPOSITORY_PULL_REQUEST_CAP_POLICY) },
};

const POLICY_SET: ObjectShape = {
  name: 'PolicySet',
  fields: {
    policies: scalarList,
    manage: scalar,
    features: object(() => FEATURE_POLICY),
    merge: object(() => MERGE_POLICY),
    security: object(() => SECURITY_POLICY),
    repo: object(() => REPO_POLICY),
    default_branch: object(() => DEFAULT_BRANCH_POLICY),
    ensure_branches: scalarList,
    branch_protection: objectList(() => BRANCH_PROTECTION_POLICY),
    rulesets: objectList(() => RULESET_POLICY),
    access: object(() => ACCESS_POLICY),
    labels: objectList(() => LABEL_POLICY),
    milestones: objectList(() => MILESTONE_POLICY),
    properties: freeMap,
    environments: objectList(() => ENVIRONMENT_POLICY),
    actions: object(() => ACTIONS_POLICY),
    dependabot: object(() => DEPENDABOT_POLICY),
    codespaces: object(() => CODESPACES_POLICY),
    copilot: object(() => COPILOT_POLICY),
    interactions: object(() => INTERACTIONS_POLICY),
    webhooks: objectList(() => WEBHOOK_POLICY),
    autolinks: objectList(() => AUTOLINK_POLICY),
    deploy_keys: objectList(() => DEPLOY_KEY_POLICY),
    pages: object(() => PAGES_POLICY),
    files: objectList(() => FILE_POLICY),
  },
};

const REPO_ENTRY: ObjectShape = {
  name: 'RepoEntry',
  fields: { ...POLICY_SET.fields, type: scalar },
};

export { POLICY_SET, REPO_ENTRY };

const CLASSIFY_RULE_CONDITION: ObjectShape = {
  name: 'ClassifyRuleCondition',
  fields: { file_exists: scalar, json: freeMap, visibility: enumeration('public', 'private') },
};

const CLASSIFY_RULE: ObjectShape = {
  name: 'ClassifyRule',
  fields: { when: object(() => CLASSIFY_RULE_CONDITION), type: scalar },
};

const CLASSIFY_CONFIG: ObjectShape = {
  name: 'ClassifyConfig',
  fields: {
    property: scalar,
    rules: objectList(() => CLASSIFY_RULE, 'ordered-append'),
  },
};

const VISIBILITY_RULE: ObjectShape = {
  name: 'VisibilityRule',
  fields: { visibility: enumeration('public', 'private') },
};

const AUDIT_CONFIG: ObjectShape = {
  name: 'AuditConfig',
  fields: {
    require_description: object(() => VISIBILITY_RULE, 'replace'),
    require_topics: object(() => VISIBILITY_RULE, 'replace'),
    max_topics: scalar,
    require_type: scalar,
  },
};

const EXCLUDE_CONFIG: ObjectShape = {
  name: 'ExcludeConfig',
  fields: { repos: { shape: { kind: 'scalar-list' }, merge: 'union' } },
};

/** The fields an owner may declare, at the root or under `owners.<login>`. */
const ORGANIZATION_PROFILE: ObjectShape = {
  name: 'OrganizationProfile',
  fields: {
    name: scalar,
    description: scalar,
    company: scalar,
    website: scalar,
    location: scalar,
    email: scalar,
    twitter_username: scalar,
  },
};

const ORGANIZATION_MEMBER_POLICY: ObjectShape = {
  name: 'OrganizationMemberPolicy',
  fields: {
    base_permission: enumeration('none', 'read', 'write', 'admin'),
    create_repositories: scalar,
    create_public_repositories: scalar,
    create_private_repositories: scalar,
    create_internal_repositories: scalar,
    fork_private_repositories: scalar,
    create_pages: scalar,
    create_public_pages: scalar,
    create_private_pages: scalar,
    web_commit_signoff_required: scalar,
    deploy_keys_enabled: scalar,
    organization_projects: scalar,
    repository_projects: scalar,
  },
};

const PROPERTY_DEFINITION: ObjectShape = {
  name: 'PropertyDefinition',
  fields: {
    value_type: enumeration('string', 'url', 'true_false', 'single_select', 'multi_select'),
    description: scalar,
    required: scalar,
    default_value: scalar,
    allowed_values: scalarList,
    values_editable_by: enumeration('org_actors', 'org_and_repo_actors'),
    require_explicit_values: scalar,
    mode: enumeration('present', 'absent'),
  },
};

const RULESET_PROPERTY_MATCH: ObjectShape = {
  name: 'RulesetPropertyMatch',
  fields: {
    name: scalar,
    values: scalarList,
    source: enumeration('custom', 'system'),
  },
};

const RULESET_REPOSITORIES: ObjectShape = {
  name: 'RulesetRepositories',
  fields: {
    include: scalarList,
    exclude: scalarList,
    properties: objectList(() => RULESET_PROPERTY_MATCH),
    exclude_properties: objectList(() => RULESET_PROPERTY_MATCH),
    protected: scalar,
  },
};

const ORGANIZATION_RULESET_POLICY: ObjectShape = {
  name: 'OrganizationRulesetPolicy',
  fields: {
    ...RULESET_POLICY.fields,
    repositories: object(() => RULESET_REPOSITORIES),
  },
};

const TEAM_MEMBERSHIP: ObjectShape = {
  name: 'TeamMembership',
  fields: {
    maintainers: scalarList,
    members: scalarList,
    authoritative: scalar,
  },
};

const TEAM_POLICY: ObjectShape = {
  name: 'TeamPolicy',
  fields: {
    name: scalar,
    description: scalar,
    privacy: enumeration('secret', 'closed'),
    notifications: scalar,
    parent: scalar,
    membership: object(() => TEAM_MEMBERSHIP),
    rename_from: scalarList,
    mode: enumeration('present', 'absent'),
  },
};

const ROLE_HOLDERS: ObjectShape = {
  name: 'RoleHolders',
  fields: { users: scalarList, teams: scalarList, authoritative: scalar },
};

const SELF_HOSTED_RUNNERS_POLICY: ObjectShape = {
  name: 'SelfHostedRunnersPolicy',
  fields: {
    enabled_repositories: enumeration('all', 'none', 'selected'),
    repositories: scalarList,
  },
};

const ORGANIZATION_OIDC_SUBJECT_POLICY: ObjectShape = {
  name: 'OrganizationOidcSubjectPolicy',
  fields: { claims: scalarList, immutable: toggle, properties: scalarList },
};

const RUNNER_GROUP_POLICY: ObjectShape = {
  name: 'RunnerGroupPolicy',
  fields: {
    visibility: enumeration('all', 'private', 'selected'),
    repositories: scalarList,
    allows_public_repositories: toggle,
    workflows: scalarList,
    mode: enumeration('present', 'absent'),
  },
};

/** What is wrong with who can use a variable or a secret of an organization. */
function accessProblem(visibility: unknown, repositories: unknown): string | undefined {
  if (
    visibility !== undefined &&
    visibility !== null &&
    !['all', 'private', 'selected'].includes(visibility as string)
  ) {
    return 'has a "visibility" that is not one of all, private, selected';
  }
  if (
    repositories !== undefined &&
    repositories !== null &&
    !(Array.isArray(repositories) && repositories.every((item) => typeof item === 'string'))
  ) {
    return 'has "repositories" that are not a list of names';
  }
  return undefined;
}

/** What is wrong with one declared organization variable. Its value is never repeated. */
function organizationVariableProblem(name: string, value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return variableProblem(name, value);
  }
  const { visibility, repositories, ...plain } = value as Record<string, unknown>;
  const refused = accessProblem(visibility, repositories);
  if (refused !== undefined) return refused;
  const changesAccess = visibility !== undefined || repositories !== undefined;
  return variableProblem(
    name,
    changesAccess && plain.value === undefined ? { ...plain, value: '' } : plain,
  );
}

const organizationSecrets: Field = {
  shape: {
    kind: 'map',
    of: () => ({ kind: 'any' }),
    foldsCase: true,
    entryProblem: organizationSecretProblem,
  },
  merge: 'merge-by-key',
};

const ORGANIZATION_DEPENDABOT_POLICY: ObjectShape = {
  name: 'OrganizationDependabotPolicy',
  fields: {
    default_level: enumeration('public', 'internal'),
    repositories: scalarList,
    secrets: organizationSecrets,
  },
};

const ORGANIZATION_CODESPACES_POLICY: ObjectShape = {
  name: 'OrganizationCodespacesPolicy',
  fields: { secrets: organizationSecrets },
};

const COPILOT_RUNNER_POLICY: ObjectShape = {
  name: 'CopilotRunnerPolicy',
  fields: {
    type: enumeration('standard', 'labeled'),
    labels: scalarList,
    group: scalar,
    allow_repository_customization: toggle,
  },
};

const ORGANIZATION_COPILOT_CODE_REVIEW_POLICY: ObjectShape = {
  name: 'OrganizationCopilotCodeReviewPolicy',
  fields: { default_effort: scalar, runner: object(() => COPILOT_RUNNER_POLICY) },
};

const ORGANIZATION_COPILOT_POLICY: ObjectShape = {
  name: 'OrganizationCopilotPolicy',
  fields: { code_review: object(() => ORGANIZATION_COPILOT_CODE_REVIEW_POLICY) },
};

const PULL_REQUEST_CAP_POLICY: ObjectShape = {
  name: 'PullRequestCapPolicy',
  fields: PULL_REQUEST_CAP_FIELDS,
};

const ORGANIZATION_INTERACTIONS_POLICY: ObjectShape = {
  name: 'OrganizationInteractionsPolicy',
  fields: { pull_request_cap: object(() => PULL_REQUEST_CAP_POLICY) },
};

const ORGANIZATION_ACTIONS_POLICY: ObjectShape = {
  name: 'OrganizationActionsPolicy',
  fields: {
    enabled_repositories: enumeration('all', 'none', 'selected'),
    repositories: scalarList,
    allowed_actions: enumeration('all', 'local_only', 'selected'),
    selected_actions: object(() => SELECTED_ACTIONS_POLICY),
    sha_pinning_required: toggle,
    workflow_permissions: object(() => WORKFLOW_PERMISSIONS_POLICY),
    fork_pull_requests: object(() => FORK_PULL_REQUESTS_POLICY),
    retention_days: count,
    self_hosted_runners: object(() => SELF_HOSTED_RUNNERS_POLICY),
    oidc_subject: object(() => ORGANIZATION_OIDC_SUBJECT_POLICY),
    runner_groups: keyedByName(mapOfObjects(() => RUNNER_GROUP_POLICY)),
    variables: {
      shape: {
        kind: 'map',
        of: () => ({ kind: 'any' }),
        foldsCase: true,
        entryProblem: organizationVariableProblem,
      },
      merge: 'merge-by-key',
    },
    secrets: organizationSecrets,
  },
};

const CONFIGURATION_VALUE = enumeration('enabled', 'disabled', 'not_set');

const AUTOSUBMIT_OPTIONS: ObjectShape = {
  name: 'DependencyAutosubmitOptions',
  fields: { labeled_runners: toggle },
};

const ALLOW_ADVANCED_OPTIONS: ObjectShape = {
  name: 'CodeScanningAllowOptions',
  fields: { allow_advanced: toggle },
};

const SETUP_RUNNER_OPTIONS: ObjectShape = {
  name: 'CodeScanningSetupOptions',
  fields: { runner_type: enumeration('standard', 'labeled', 'not_set'), runner_label: scalar },
};

const SECURITY_CONFIGURATION_SETTINGS: ObjectShape = {
  name: 'SecurityConfigurationSettings',
  fields: {
    advanced_security: enumeration('enabled', 'disabled', 'code_security', 'secret_protection'),
    dependency_graph: CONFIGURATION_VALUE,
    dependency_graph_autosubmit_action: CONFIGURATION_VALUE,
    dependabot_alerts: CONFIGURATION_VALUE,
    dependabot_reachability: CONFIGURATION_VALUE,
    dependabot_security_updates: CONFIGURATION_VALUE,
    dependabot_delegated_alert_dismissal: CONFIGURATION_VALUE,
    code_security: CONFIGURATION_VALUE,
    code_scanning_default_setup: CONFIGURATION_VALUE,
    code_scanning_delegated_alert_dismissal: CONFIGURATION_VALUE,
    secret_protection: CONFIGURATION_VALUE,
    secret_scanning: CONFIGURATION_VALUE,
    secret_scanning_push_protection: CONFIGURATION_VALUE,
    secret_scanning_delegated_bypass: CONFIGURATION_VALUE,
    secret_scanning_validity_checks: CONFIGURATION_VALUE,
    secret_scanning_non_provider_patterns: CONFIGURATION_VALUE,
    secret_scanning_generic_secrets: CONFIGURATION_VALUE,
    secret_scanning_generic_secrets_push_protection: CONFIGURATION_VALUE,
    secret_scanning_delegated_alert_dismissal: CONFIGURATION_VALUE,
    secret_scanning_extended_metadata: CONFIGURATION_VALUE,
    private_vulnerability_reporting: CONFIGURATION_VALUE,
    dependency_graph_autosubmit_action_options: object(() => AUTOSUBMIT_OPTIONS),
    code_scanning_options: object(() => ALLOW_ADVANCED_OPTIONS),
    code_scanning_default_setup_options: object(() => SETUP_RUNNER_OPTIONS),
  },
};

const SECURITY_CONFIGURATION_POLICY: ObjectShape = {
  name: 'SecurityConfigurationPolicy',
  fields: {
    name: scalar,
    rename_from: scalarList,
    description: scalar,
    settings: object(() => SECURITY_CONFIGURATION_SETTINGS),
    enforcement: enumeration('enforced', 'unenforced'),
    default_for: enumeration('all', 'none', 'public', 'private_and_internal'),
    repositories: scalarList,
    mode: enumeration('present', 'absent'),
  },
  problem: (configuration) => {
    const { name, mode } = configuration;
    if (typeof name !== 'string' || name === '') return 'needs a "name" written as text';
    return mode === 'absent' && writtenBeside(configuration, 'name', 'mode')
      ? 'is removed with "mode: absent", which takes only "name"'
      : undefined;
  },
};

const IMMUTABLE_RELEASES_POLICY: ObjectShape = {
  name: 'ImmutableReleasesPolicy',
  fields: {
    enforced_repositories: enumeration('all', 'none', 'selected'),
    repositories: scalarList,
  },
};

const ORGANIZATION_SECURITY_POLICY: ObjectShape = {
  name: 'OrganizationSecurityPolicy',
  fields: {
    configurations: objectList(() => SECURITY_CONFIGURATION_POLICY),
    immutable_releases: object(() => IMMUTABLE_RELEASES_POLICY),
    push_protection_patterns: {
      shape: {
        kind: 'map',
        of: () => ({ kind: 'scalar', values: ['enabled', 'disabled', 'not-set'] }),
      },
      merge: 'merge-by-key',
    },
  },
};

const ORGANIZATION_POLICY: ObjectShape = {
  name: 'OrganizationPolicy',
  fields: {
    security: object(() => ORGANIZATION_SECURITY_POLICY),
    actions: object(() => ORGANIZATION_ACTIONS_POLICY),
    dependabot: object(() => ORGANIZATION_DEPENDABOT_POLICY),
    codespaces: object(() => ORGANIZATION_CODESPACES_POLICY),
    copilot: object(() => ORGANIZATION_COPILOT_POLICY),
    interactions: object(() => ORGANIZATION_INTERACTIONS_POLICY),
    webhooks: objectList(() => WEBHOOK_POLICY),
    profile: object(() => ORGANIZATION_PROFILE),
    members: object(() => ORGANIZATION_MEMBER_POLICY),
    properties: mapOfObjects(() => PROPERTY_DEFINITION),
    rulesets: objectList(() => ORGANIZATION_RULESET_POLICY),
    teams: keyedByName(mapOfObjects(() => TEAM_POLICY)),
    roles: mapOfObjects(() => ROLE_HOLDERS),
  },
};

const OWNER_FIELDS: Readonly<Record<string, Field>> = {
  organization: object(() => ORGANIZATION_POLICY),
  classify: object(() => CLASSIFY_CONFIG),
  audit: object(() => AUDIT_CONFIG),
  defaults: object(() => POLICY_SET),
  types: mapOfObjects(() => POLICY_SET),
  repos: keyedByName(mapOfObjects(() => REPO_ENTRY)),
  exclude: object(() => EXCLUDE_CONFIG),
};

/** What one entry under `owners` may declare. */
export const OWNER_BLOCK: ObjectShape = { name: 'OwnerBlock', fields: OWNER_FIELDS };

/** What a configuration file may declare at its root. */
export const CONFIG: ObjectShape = {
  name: 'Config',
  fields: {
    version: scalar,
    owner: scalar,
    owners: keyedByName(mapOfObjects(() => OWNER_BLOCK)),
    imports: { shape: { kind: 'scalar-list' }, merge: 'not-layered' },
    policies: mapOfObjects(() => POLICY_SET),
    ...OWNER_FIELDS,
  },
};

/**
 * The precedence chain, widest first, as it is published.
 *
 * Every entry is resolved key by key against the one before it, so a narrower
 * layer that says nothing about a setting leaves the wider layer's answer
 * standing.
 *
 * @deprecated Read `reference/config-model.json`, shipped with the package.
 */
export const PRECEDENCE: readonly string[] = [
  'imported files, in declaration order',
  'root policies referenced by the layer being resolved',
  'root defaults',
  'owner defaults',
  'types.<type>',
  'repos.<name>',
];

/**
 * Every field whose combining rule is worth stating, once per declaring
 * object.
 *
 * Stated per object rather than per path on purpose: a policy set reached
 * through `defaults`, through `types.<type>` or through an owner is the same
 * policy set, and repeating its rules at each of those addresses would suggest
 * they could differ. Plain scalars are omitted, because "the narrower value
 * wins" is the rule nobody needs told.
 *
 * @deprecated Read `reference/config-model.json`, shipped with the package.
 */
export function collectionSemantics(): SemanticsEntry[] {
  const entries: SemanticsEntry[] = [];
  const visited = new Set<string>();

  const visit = (shape: ObjectShape): void => {
    if (visited.has(shape.name)) return;
    visited.add(shape.name);
    for (const [field, declared] of Object.entries(shape.fields)) {
      if (declared.merge !== 'scalar') {
        entries.push({ shape: shape.name, field, merge: declared.merge });
      }
      if (declared.shape.kind === 'object' || declared.shape.kind === 'object-list') {
        visit(declared.shape.of());
      }
      if (declared.shape.kind === 'map') {
        const value = declared.shape.of();
        if (value.kind === 'object') visit(value.of());
      }
    }
  };

  visit(CONFIG);
  return entries.sort(
    (left, right) => left.shape.localeCompare(right.shape) || left.field.localeCompare(right.field),
  );
}

/**
 * The published description of the configuration contract.
 *
 * @deprecated Read `reference/config-model.json`, shipped with the package.
 */
export function configModel(): {
  schemaVersion: number;
  contractVersion: number;
  precedence: readonly string[];
  semantics: SemanticsEntry[];
} {
  return {
    schemaVersion: 1,
    contractVersion: 1,
    precedence: PRECEDENCE,
    semantics: collectionSemantics(),
  };
}
