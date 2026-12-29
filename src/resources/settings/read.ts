/**
 * The settings of a repository, flattened into the same dotted keys the
 * configuration uses.
 */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { graphqlRequest, valueOrUnreadable } from '../../transports/graphql.js';
import { UNANSWERED, readFailure, shortened } from '../diagnostics.js';
import { readAiScan } from '../ai-scan.js';
import { probe } from '../reads.js';
import { CHANGED_BY_MUTATION } from './keys.js';
import type {
  GraphqlFailure,
  GraphqlFailureKind,
  OnReadError,
  PolicySet,
  ReadFailure,
  ReadFailures,
  ExistingCodeScanning,
  ExistingDependabotRunner,
  RepoDetail,
  RepoState,
  SettingValue,
} from '../../types/index.js';

/**
 * Endpoints that answer 200 with `{ enabled: boolean }` rather than encoding
 * the answer in the status code. A 404 from one of these is not "disabled" —
 * it means the endpoint was not reachable for this repository at all, which is
 * exactly the case `UNREADABLE` exists for.
 */
async function enabledFlag(
  octokit: Octokit,
  route: string,
  owner: string,
  repo: string,
  onError: OnReadError,
): Promise<boolean | typeof UNREADABLE> {
  try {
    const { data } = await octokit.request(route, { owner, repo });
    const enabled = (data as { enabled?: boolean }).enabled;
    if (typeof enabled === 'boolean') return enabled;
    onError(UNANSWERED);
    return UNREADABLE;
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/**
 * Settings GitHub exposes on its GraphQL API and nowhere else, with the field
 * each one is read from.
 *
 * `features.discussions` is deliberately absent: the REST repository response
 * already carries it, and reading it here as well would make a failed GraphQL
 * request turn a value that was in hand into an unreadable one. Only its
 * *write* needs GraphQL, which is what {@link RepoDetail.nodeId} is for.
 */
const GRAPHQL_ONLY_SETTINGS: ReadonlyArray<readonly [string, string]> = [
  ['features.sponsorships', 'hasSponsorshipsEnabled'],
  ['features.pull_requests', 'hasPullRequestsEnabled'],
  ['repo.issue_creation', 'issueCreationPolicy'],
  ['repo.pull_request_creation', 'pullRequestCreationPolicy'],
];

const REPOSITORY_SETTINGS_QUERY = `
  query RepositorySettings($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      id
      ${GRAPHQL_ONLY_SETTINGS.map(([, field]) => field).join('\n      ')}
    }
  }
`;

interface GraphqlRepositorySettings {
  repository: ({ id: string } & Record<string, unknown>) | null;
}

/**
 * The settings only GraphQL knows about, plus the node identity its mutation
 * needs, in one request.
 *
 * Asked for only when a policy manages one of them, because most repositories
 * declare none and the request costs the same either way. Every field narrows
 * to `UNREADABLE` on failure, exactly as a REST read does, so the planner
 * blocks it for the same reason and reports it the same way — which is the
 * whole point of the normalized transport.
 */
async function readGraphqlSettings(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<{
  nodeId?: string;
  settings: Record<string, SettingValue>;
  failures: ReadFailures;
}> {
  const outcome = await graphqlRequest<GraphqlRepositorySettings>(
    octokit,
    REPOSITORY_SETTINGS_QUERY,
    { owner, name: repo },
  );

  const settings: Record<string, SettingValue> = {};
  for (const [key, field] of GRAPHQL_ONLY_SETTINGS) {
    const value = valueOrUnreadable(
      outcome,
      `repository.${field}`,
      (data) => data.repository?.[field],
    );
    settings[key] =
      value === UNREADABLE || typeof value === 'boolean' || typeof value === 'string'
        ? (value as SettingValue)
        : UNREADABLE;
  }

  const id = valueOrUnreadable(outcome, 'repository.id', (data) => data.repository?.id);
  const failures: ReadFailures = {};
  const [failure] = outcome.failures;
  if (failure) {
    const unread = [...GRAPHQL_ONLY_SETTINGS.map(([key]) => key), ...CHANGED_BY_MUTATION];
    for (const key of unread) {
      if (settings[key] === UNREADABLE || (settings[key] === undefined && typeof id !== 'string')) {
        failures[key] = queryFailure(failure);
      }
    }
  }
  return { ...(typeof id === 'string' ? { nodeId: id } : {}), settings, failures };
}

const QUERY_FAILURES: Readonly<Record<GraphqlFailureKind, ReadFailure['code']>> = {
  forbidden: 'read.forbidden',
  'not-found': 'read.not-found',
  'rate-limited': 'read.rate-limited',
  unprocessable: 'read.failed',
  unavailable: 'read.failed',
};

function queryFailure({ kind, message }: GraphqlFailure): ReadFailure {
  return {
    code: QUERY_FAILURES[kind],
    reason: `GitHub did not answer the query (${shortened(message)})`,
  };
}

/**
 * Whether a policy manages anything that has to be changed through GraphQL,
 * and therefore needs the repository's node identity read alongside it.
 */
function needsGraphql(policy: PolicySet): boolean {
  return [...CHANGED_BY_MUTATION].some((key) => {
    const [group = '', name = ''] = key.split('.');
    const declared = (policy as unknown as Record<string, Record<string, unknown> | undefined>)[
      group
    ];
    return declared?.[name] !== undefined && declared?.[name] !== null;
  });
}

/**
 * Whether published releases are immutable, and whether the owner is the one
 * deciding that.
 *
 * The same response answers both, so the enforcement half is free: an owner
 * that enforces immutable releases leaves the repository able to read the
 * setting but not to turn it off. Reporting that as a blocked change is only
 * possible because it is read here rather than discovered from a rejected
 * request.
 */
async function immutableReleasesState(
  octokit: Octokit,
  owner: string,
  repo: string,
  onError: OnReadError,
): Promise<{ enabled: boolean | typeof UNREADABLE; enforcedByOwner: boolean }> {
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/immutable-releases', {
      owner,
      repo,
    });
    const answer = data as { enabled?: boolean; enforced_by_owner?: boolean };
    if (typeof answer.enabled !== 'boolean') onError(UNANSWERED);
    return {
      enabled: typeof answer.enabled === 'boolean' ? answer.enabled : UNREADABLE,
      enforcedByOwner: answer.enforced_by_owner === true,
    };
  } catch (error) {
    onError(error);
    return { enabled: UNREADABLE, enforcedByOwner: false };
  }
}

/** A bypass reviewer as GitHub lists it. */
interface ListedReviewer {
  reviewer_id: number;
  reviewer_type: 'TEAM' | 'ROLE';
  mode?: 'ALWAYS' | 'EXEMPT';
}

/** The languages GitHub lists apart from the one it analyzes them as. */
const ANALYZED_AS: Readonly<Record<string, string>> = {
  javascript: 'javascript-typescript',
  typescript: 'javascript-typescript',
  java: 'java-kotlin',
  kotlin: 'java-kotlin',
  c: 'c-cpp',
  cpp: 'c-cpp',
};

/**
 * What the answer holds of the options, leaving out what it does not. No
 * language and no update date means the first analysis has not ended.
 */
function codeScanningOptions(
  answer: ExistingCodeScanning & { updated_at?: string | null },
): ExistingCodeScanning {
  const { languages, query_suite, threat_model, runner_type, runner_label } = answer;
  const pending = languages?.length === 0 && !answer.updated_at;
  return {
    ...(pending ? { languagesPending: true as const } : {}),
    ...(languages && !pending
      ? { languages: [...new Set(languages.map((name) => ANALYZED_AS[name] ?? name))] }
      : {}),
    ...(query_suite ? { query_suite } : {}),
    ...(threat_model ? { threat_model } : {}),
    ...(runner_type ? { runner_type } : {}),
    ...(runner_label ? { runner_label } : {}),
  };
}

async function codeScanningState(
  octokit: Octokit,
  owner: string,
  repo: string,
  found: { options?: ExistingCodeScanning },
  onError: OnReadError,
): Promise<boolean | typeof UNREADABLE> {
  try {
    const { data } = await octokit.request(
      'GET /repos/{owner}/{repo}/code-scanning/default-setup',
      { owner, repo },
    );
    const answer = data as ExistingCodeScanning & { state?: string };
    const state = answer.state;
    if (state === 'configured') found.options = codeScanningOptions(answer);
    if (state !== undefined) return state === 'configured';
    onError(UNANSWERED);
    return UNREADABLE;
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

/** Whether GitHub Actions is off. An answer that does not say so counts as on. */
async function actionsDisabled(octokit: Octokit, owner: string, repo: string): Promise<boolean> {
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/actions/permissions', {
      owner,
      repo,
    });
    return (data as { enabled?: boolean }).enabled === false;
  } catch {
    return false;
  }
}

/**
 * The Dependabot runner. Whether Actions is off is asked only when labeled
 * runners are wanted on a repository that uses standard ones and is, or is to
 * be, other than public, since GitHub takes them nowhere else.
 */
async function dependabotRunnerState(
  octokit: Octokit,
  owner: string,
  repo: string,
  visibility: unknown,
  policy: PolicySet,
  onError: OnReadError,
): Promise<ExistingDependabotRunner | undefined> {
  let held: ExistingDependabotRunner;
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/dependabot/runner-settings', {
      owner,
      repo,
    });
    const answer = data as {
      runner_type?: ExistingDependabotRunner['type'];
      runner_labels?: string[];
      runner_group?: string | null;
    };
    const { runner_type: type, runner_labels: labels, runner_group: group } = answer;
    if (type === undefined) {
      onError(UNANSWERED);
      return undefined;
    }
    held = {
      type,
      ...(labels?.[0] ? { label: labels[0] } : {}),
      ...(group ? { group } : {}),
    };
  } catch (error) {
    onError(error);
    return undefined;
  }
  const labeled =
    policy.security?.dependabot_runner?.type === 'labeled' &&
    held.type === 'standard' &&
    (policy.repo?.visibility ?? visibility) !== 'public';
  return labeled && (await actionsDisabled(octokit, owner, repo))
    ? { ...held, actionsDisabled: true }
    : held;
}

/** The security settings GitHub serves from an endpoint of their own. */
type SeparateSetting =
  | 'vulnerability_alerts'
  | 'automated_security_fixes'
  | 'private_vulnerability_reporting'
  | 'immutable_releases'
  | 'code_scanning_default_setup';

/**
 * Whether a separate setting is worth its request: there is no policy, so
 * everything is shown, or the policy declares it. The options of the code
 * scanning default setup are compared with the same answer that says whether
 * it is on.
 */
function needsSeparate(policy: PolicySet | undefined, setting: SeparateSetting): boolean {
  if (policy === undefined) return true;
  const declared = policy.security;
  if (isManaged(declared?.[setting])) return true;
  return setting === 'code_scanning_default_setup' && isManaged(declared?.code_scanning);
}

/**
 * The settings of one repository, with the identity its mutation is addressed
 * to, what the owner enforces and why a value could not be read.
 *
 * @param policy - The declared policy, which decides whether the settings only
 *   GraphQL knows about and the security settings with an endpoint of their own
 *   are asked for. A separate security setting it does not declare is absent
 *   from the result. Without a policy every security setting is read, except
 *   the Dependabot runner and the AI scans, which are read when declared.
 */
export async function readRepositorySettings(
  octokit: Octokit,
  owner: string,
  base: RepoState,
  policy?: PolicySet,
): Promise<
  Pick<
    RepoDetail,
    | 'settings'
    | 'nodeId'
    | 'enforced'
    | 'readFailures'
    | 'has_pages'
    | 'codeScanning'
    | 'dependabotRunner'
    | 'aiScan'
    | 'bypassReviewers'
  >
> {
  const { data } = await octokit.repos.get({ owner, repo: base.name });
  const analysis = (
    data as { security_and_analysis?: Record<string, { status?: string } | undefined> }
  ).security_and_analysis;
  const reviewers = (
    analysis?.secret_scanning_delegated_bypass_options as
      { reviewers?: ListedReviewer[] } | undefined
  )?.reviewers;
  const enabled = (key: string): boolean | typeof UNREADABLE => {
    const status = analysis?.[key]?.status;
    return status === undefined ? UNREADABLE : status === 'enabled';
  };

  const settings: RepoDetail['settings'] = {
    'features.issues': data.has_issues ?? null,
    'features.wiki': data.has_wiki ?? null,
    'features.projects': data.has_projects ?? null,
    'features.discussions': (data as { has_discussions?: boolean }).has_discussions ?? null,

    'merge.allow_squash': data.allow_squash_merge ?? null,
    'merge.allow_merge_commit': data.allow_merge_commit ?? null,
    'merge.allow_rebase': data.allow_rebase_merge ?? null,
    'merge.allow_auto_merge': data.allow_auto_merge ?? null,
    'merge.allow_update_branch': data.allow_update_branch ?? null,
    'merge.delete_branch_on_merge': data.delete_branch_on_merge ?? null,
    'merge.squash_title': data.squash_merge_commit_title ?? null,
    'merge.squash_message': data.squash_merge_commit_message ?? null,
    'merge.merge_commit_title': data.merge_commit_title ?? null,
    'merge.merge_commit_message': data.merge_commit_message ?? null,

    'repo.description': data.description ?? null,
    'repo.homepage': data.homepage ?? null,
    'repo.topics': data.topics ?? [],
    'repo.name': data.name,
    'repo.visibility': data.visibility ?? (data.private ? 'private' : 'public'),
    'repo.archived': data.archived ?? null,
    'repo.template': (data as { is_template?: boolean }).is_template ?? null,
    'repo.allow_forking': data.allow_forking ?? null,
    'repo.web_commit_signoff_required':
      (data as { web_commit_signoff_required?: boolean }).web_commit_signoff_required ?? null,

    'security.secret_scanning': enabled('secret_scanning'),
    'security.secret_scanning_push_protection': enabled('secret_scanning_push_protection'),
    'security.advanced_security': enabled('advanced_security'),
    'security.code_security': enabled('code_security'),
    'security.secret_scanning_non_provider_patterns': enabled(
      'secret_scanning_non_provider_patterns',
    ),
    'security.secret_scanning_ai_detection': enabled('secret_scanning_ai_detection'),
    'security.secret_scanning_delegated_alert_dismissal': enabled(
      'secret_scanning_delegated_alert_dismissal',
    ),
    'security.secret_scanning_delegated_bypass': enabled('secret_scanning_delegated_bypass'),
  };

  const readFailures: ReadFailures = {};
  const unread =
    (key: string): OnReadError =>
    (error) => {
      readFailures[`security.${key}`] = error === UNANSWERED ? UNANSWERED : readFailure(error);
    };
  const setup: { options?: ExistingCodeScanning } = {};
  const asked = <T>(setting: SeparateSetting, request: () => Promise<T>): Promise<T | undefined> =>
    needsSeparate(policy, setting) ? request() : Promise.resolve(undefined);
  const [alerts, codeScanning, autoFixes, privateReporting, immutableReleases] = await Promise.all([
    asked('vulnerability_alerts', () =>
      probe(
        octokit,
        'GET /repos/{owner}/{repo}/vulnerability-alerts',
        owner,
        base.name,
        {},
        unread('vulnerability_alerts'),
      ),
    ),
    asked('code_scanning_default_setup', () =>
      codeScanningState(octokit, owner, base.name, setup, unread('code_scanning_default_setup')),
    ),
    asked('automated_security_fixes', () =>
      enabledFlag(
        octokit,
        'GET /repos/{owner}/{repo}/automated-security-fixes',
        owner,
        base.name,
        unread('automated_security_fixes'),
      ),
    ),
    asked('private_vulnerability_reporting', () =>
      enabledFlag(
        octokit,
        'GET /repos/{owner}/{repo}/private-vulnerability-reporting',
        owner,
        base.name,
        unread('private_vulnerability_reporting'),
      ),
    ),
    asked('immutable_releases', () =>
      immutableReleasesState(octokit, owner, base.name, unread('immutable_releases')),
    ),
  ]);
  if (alerts !== undefined) settings['security.vulnerability_alerts'] = alerts;
  if (codeScanning !== undefined) {
    settings['security.code_scanning_default_setup'] = codeScanning;
  }
  if (autoFixes !== undefined) settings['security.automated_security_fixes'] = autoFixes;
  if (privateReporting !== undefined) {
    settings['security.private_vulnerability_reporting'] = privateReporting;
  }
  if (immutableReleases !== undefined) {
    settings['security.immutable_releases'] = immutableReleases.enabled;
  }

  const dependabotRunner =
    policy && isManaged(policy.security?.dependabot_runner)
      ? await dependabotRunnerState(
          octokit,
          owner,
          base.name,
          settings['repo.visibility'],
          policy,
          unread('dependabot_runner'),
        )
      : undefined;
  const aiScan = Object.values(policy?.security?.ai_scan ?? {}).some(isManaged)
    ? await readAiScan(
        octokit,
        'GET /repos/{owner}/{repo}/code-scanning/ai-scan',
        { owner, repo: base.name },
        unread('ai_scan.'),
      )
    : undefined;

  const enforced: Record<string, string> = {};
  if (immutableReleases?.enforcedByOwner) {
    enforced['security.immutable_releases'] =
      `${owner} enforces immutable releases across its repositories`;
  }

  const graphql =
    policy && needsGraphql(policy)
      ? await readGraphqlSettings(octokit, owner, base.name)
      : { settings: {}, failures: {} };
  Object.assign(settings, graphql.settings);
  Object.assign(readFailures, graphql.failures);

  return {
    settings,
    ...(graphql.nodeId ? { nodeId: graphql.nodeId } : {}),
    ...(Object.keys(enforced).length > 0 ? { enforced } : {}),
    ...(Object.keys(readFailures).length > 0 ? { readFailures } : {}),
    ...(data.has_pages === undefined ? {} : { has_pages: data.has_pages }),
    ...(setup.options ? { codeScanning: setup.options } : {}),
    ...(dependabotRunner ? { dependabotRunner } : {}),
    ...(aiScan ? { aiScan } : {}),
    ...(reviewers
      ? {
          bypassReviewers: reviewers.map(({ reviewer_id, reviewer_type, mode }) => ({
            reviewer_id,
            reviewer_type,
            mode: mode ?? 'ALWAYS',
          })),
        }
      : {}),
  };
}
