/** Sending the settings of a repository. */

import type { Octokit } from '@octokit/rest';
import { graphqlRequest } from '../../transports/graphql.js';
import { errorStatus } from '../../transports/errors.js';
import { attempt, describeError } from '../outcomes.js';
import { scanKept } from '../ai-scan.js';
import { productRefusal, unmadeInRepository } from '../refusals.js';
import { ARCHIVE_KEY } from './keys.js';
import type {
  AiScanBody,
  BypassReviewer,
  Change,
  ChangeOutcome,
  CodeScanningBody,
  DependabotRunnerBody,
  PlannedChange,
  ResourceScopes,
  SettingsPayload,
  UnattributedOutcome,
} from '../../types/index.js';

/** Maps dotted plan keys to fields in the repository update body. */
const PATCH_FIELDS: Record<string, string> = {
  'features.issues': 'has_issues',
  'features.wiki': 'has_wiki',
  'features.projects': 'has_projects',
  'merge.allow_squash': 'allow_squash_merge',
  'merge.allow_merge_commit': 'allow_merge_commit',
  'merge.allow_rebase': 'allow_rebase_merge',
  'merge.allow_auto_merge': 'allow_auto_merge',
  'merge.allow_update_branch': 'allow_update_branch',
  'merge.delete_branch_on_merge': 'delete_branch_on_merge',
  'merge.squash_title': 'squash_merge_commit_title',
  'merge.squash_message': 'squash_merge_commit_message',
  'merge.merge_commit_title': 'merge_commit_title',
  'merge.merge_commit_message': 'merge_commit_message',
  'repo.description': 'description',
  'repo.homepage': 'homepage',
  'repo.allow_forking': 'allow_forking',
  'repo.web_commit_signoff_required': 'web_commit_signoff_required',
  'repo.visibility': 'visibility',
  'repo.template': 'is_template',
  'repo.name': 'name',
};

/**
 * Maps dotted plan keys to fields in the nested security settings object, in the
 * order they are sent: the products, secret scanning, and what depends on it.
 */
const SECURITY_AND_ANALYSIS_FIELDS: Record<string, string> = {
  'security.advanced_security': 'advanced_security',
  'security.code_security': 'code_security',
  'security.secret_scanning': 'secret_scanning',
  'security.secret_scanning_push_protection': 'secret_scanning_push_protection',
  'security.secret_scanning_non_provider_patterns': 'secret_scanning_non_provider_patterns',
  'security.secret_scanning_ai_detection': 'secret_scanning_ai_detection',
  'security.secret_scanning_delegated_alert_dismissal': 'secret_scanning_delegated_alert_dismissal',
  'security.secret_scanning_delegated_bypass': 'secret_scanning_delegated_bypass',
};

const BYPASS_REVIEWERS = 'security.secret_scanning_bypass_reviewers';

/** Whether a change is sent inside the nested security settings object. */
const inSecurityAndAnalysis = (key: string): boolean =>
  key in SECURITY_AND_ANALYSIS_FIELDS || key === BYPASS_REVIEWERS;

/** GitHub only honors the reviewers of a bypass it is told is enabled. */
function bypassReviewers(reviewers: BypassReviewer[]): Record<string, unknown> {
  return {
    secret_scanning_delegated_bypass: { status: 'enabled' },
    secret_scanning_delegated_bypass_options: { reviewers },
  };
}

/**
 * Maps dotted plan keys to fields of GitHub's `updateRepository` mutation, for
 * the settings its REST API cannot change at all.
 */
export const MUTATION_FIELDS: Record<string, string> = {
  'features.discussions': 'hasDiscussionsEnabled',
  'features.sponsorships': 'hasSponsorshipsEnabled',
  'features.pull_requests': 'hasPullRequestsEnabled',
  'repo.issue_creation': 'issueCreationPolicy',
  'repo.pull_request_creation': 'pullRequestCreationPolicy',
};

const UPDATE_REPOSITORY_MUTATION = `
  mutation UpdateRepositorySettings($input: UpdateRepositoryInput!) {
    updateRepository(input: $input) {
      repository { id }
    }
  }
`;

/**
 * Security toggles that are their own endpoint, enabled with PUT and disabled
 * with DELETE, with no request body either way.
 */
const PUT_DELETE_TOGGLES: Record<string, string> = {
  'security.vulnerability_alerts': '/repos/{owner}/{repo}/vulnerability-alerts',
  'security.automated_security_fixes': '/repos/{owner}/{repo}/automated-security-fixes',
  'security.private_vulnerability_reporting':
    '/repos/{owner}/{repo}/private-vulnerability-reporting',
  'security.immutable_releases': '/repos/{owner}/{repo}/immutable-releases',
};

const UNCHANGED: UnattributedOutcome = {
  outcome: 'blocked',
  error: 'GitHub accepted the request and left it as it was',
  blockedCode: 'unsupported.plan',
};

interface Analysis {
  status?: string;
  reviewers?: Array<Partial<BypassReviewer>>;
}

const reviewerSet = (reviewers: ReadonlyArray<Partial<BypassReviewer>>): string =>
  reviewers
    .map(({ reviewer_type: type, reviewer_id: id, mode }) => `${type}:${id}:${mode ?? 'ALWAYS'}`)
    .sort()
    .join();

/**
 * The keys of the security settings the answer shows GitHub did not change. A
 * field the answer does not carry is not judged.
 */
function leftAsItWas(sent: Record<string, unknown>, answer: unknown): Set<string> {
  const held =
    (answer as { security_and_analysis?: Record<string, Analysis | undefined> | null } | undefined)
      ?.security_and_analysis ?? {};
  const differs = (field: string): boolean => {
    const wanted = (sent[field] as Analysis | undefined)?.status;
    const found = held[field]?.status;
    return wanted !== undefined && found !== undefined && found !== wanted;
  };
  const kept = new Set(
    Object.entries(SECURITY_AND_ANALYSIS_FIELDS)
      .filter(([, field]) => differs(field))
      .map(([key]) => key),
  );
  const wanted = (sent.secret_scanning_delegated_bypass_options as Analysis | undefined)?.reviewers;
  const found = held.secret_scanning_delegated_bypass_options?.reviewers;
  if (
    wanted &&
    (differs('secret_scanning_delegated_bypass') ||
      (found && reviewerSet(found) !== reviewerSet(wanted)))
  ) {
    kept.add(BYPASS_REVIEWERS);
  }
  return kept;
}

/**
 * The changes in the order they are written: unarchiving, the repository
 * update, the mutation, the settings with an endpoint of their own, and
 * archiving.
 *
 * Archiving is its own request rather than a field of the bundled one, because
 * its position matters: once it lands nothing else can be written, and until
 * it is undone nothing else can be written either. The planner puts the rest
 * of the run on the correct side of it; sending it in the same body as those
 * changes would leave GitHub to decide the order instead.
 */
export function writeOrder(
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Array<PlannedChange<SettingsPayload>> {
  const toggles = Object.keys(PUT_DELETE_TOGGLES);
  const rank = (change: PlannedChange<SettingsPayload>): number => {
    if (change.key === ARCHIVE_KEY) return change.to === false ? 0 : toggles.length + 5;
    if (PATCH_FIELDS[change.key] ?? SECURITY_AND_ANALYSIS_FIELDS[change.key]) return 1;
    if (change.key === BYPASS_REVIEWERS) return 1;
    if (MUTATION_FIELDS[change.key]) return 2;
    if (change.key === 'repo.topics') return 3;
    const toggle = toggles.indexOf(change.key);
    return toggle >= 0 ? 4 + toggle : toggles.length + 4;
  };
  return [...changes].sort((first, second) => rank(first) - rank(second));
}

/**
 * Send the settings changes of one repository.
 *
 * Grouped by the endpoint each key actually belongs to, not one call per
 * setting: everything that fits in the repository PATCH body — features,
 * merge options, description, homepage, and the two security_and_analysis
 * toggles, which GitHub nests inside the same PATCH rather than exposing
 * separately — goes in a single request. Enabling five such settings costs
 * one API call, not five. Everything else has an endpoint of its own.
 *
 * Each group succeeds or fails together: if the one PATCH request for a
 * repository's settings fails, every change bundled into it is reported as
 * failed with the same reason, since none of them actually happened.
 *
 * Once a rename of the repository succeeds, every later request uses the new
 * name.
 */
export async function applySettings(
  { octokit, owner, repo, renamed }: ResourceScopes['repository']['write'],
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Promise<ChangeOutcome[]> {
  const outcomes: ChangeOutcome[] = [];
  /** The name the repository answers to now. */
  let address = repo;

  const archive = changes.find((change) => change.key === ARCHIVE_KEY);
  if (archive?.to === false) {
    outcomes.push(await attempt(archive, () => setArchived(octokit, owner, address, false)));
  }

  const patchBody: Record<string, unknown> = {};
  const bundled: Change[] = [];

  for (const change of changes) {
    if (change.key === ARCHIVE_KEY) continue;
    const field = PATCH_FIELDS[change.key];
    if (field) {
      /**
       * A setting GitHub will not accept alone brings its companion with it.
       * A companion that is itself a planned change sets the same field from
       * its own branch of this loop; whichever arrives first wins, and both
       * carry the value the configuration declared, so the two agree.
       */
      for (const [key, value] of Object.entries(companionsOf(change))) {
        const companionField = PATCH_FIELDS[key];
        if (companionField && !(companionField in patchBody)) patchBody[companionField] = value;
      }
      patchBody[field] = change.to;
      bundled.push(change);
    } else if (inSecurityAndAnalysis(change.key)) bundled.push(change);
  }

  let securityAndAnalysis: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(SECURITY_AND_ANALYSIS_FIELDS)) {
    const change = bundled.find((candidate) => candidate.key === key);
    if (change) securityAndAnalysis[field] = { status: change.to ? 'enabled' : 'disabled' };
  }
  const reviewing = changes.find((change) => change.key === BYPASS_REVIEWERS);
  if (reviewing) {
    securityAndAnalysis = {
      ...securityAndAnalysis,
      ...bypassReviewers(reviewing.payload?.reviewers ?? []),
    };
  }

  if (Object.keys(securityAndAnalysis).length > 0) {
    patchBody.security_and_analysis = securityAndAnalysis;
  }

  if (bundled.length > 0) {
    try {
      const { data } = await octokit.request('PATCH /repos/{owner}/{repo}', {
        owner,
        repo: address,
        ...patchBody,
      });
      if (typeof patchBody.name === 'string') {
        /** GitHub may give the repository another spelling than the one asked for. */
        const given = (data as { name?: unknown } | undefined)?.name;
        address = typeof given === 'string' ? given : patchBody.name;
        renamed(address);
      }
      const kept = leftAsItWas(securityAndAnalysis, data);
      outcomes.push(
        ...bundled.map(({ id, key }) =>
          kept.has(key) ? { id, ...UNCHANGED } : { id, outcome: 'applied' as const },
        ),
      );
    } catch (error) {
      const message = describeError(error);
      const refused = productRefusal(error);
      outcomes.push(
        ...bundled.map(({ id, key }) =>
          refused && inSecurityAndAnalysis(key)
            ? { id, ...refused }
            : { id, outcome: 'failed' as const, error: message },
        ),
      );
    }
  }

  outcomes.push(...(await applyMutationSettings(octokit, changes)));

  const topics = changes.find((c) => c.key === 'repo.topics');
  if (topics) {
    outcomes.push(
      await attempt(topics, () =>
        octokit.request('PUT /repos/{owner}/{repo}/topics', {
          owner,
          repo: address,
          names: Array.isArray(topics.to) ? (topics.to as string[]) : [],
        }),
      ),
    );
  }

  for (const [key, path] of Object.entries(PUT_DELETE_TOGGLES)) {
    const change = changes.find((c) => c.key === key);
    if (!change) continue;
    outcomes.push(
      await attempt(change, () =>
        octokit.request(`${change.to ? 'PUT' : 'DELETE'} ${path}`, { owner, repo: address }),
      ),
    );
  }

  outcomes.push(...(await applyDefaultSetup(octokit, owner, address, changes)));
  outcomes.push(...(await applyDependabotRunner(octokit, owner, address, changes)));
  outcomes.push(...(await applyAiScan(octokit, owner, address, changes)));

  if (archive?.to === true) {
    outcomes.push(await attempt(archive, () => setArchived(octokit, owner, address, true)));
  }

  return outcomes;
}

/**
 * Configure the code scanning default setup and its options with one request.
 * GitHub accepts it and works in the background.
 */
async function applyDefaultSetup(
  octokit: Octokit,
  owner: string,
  repo: string,
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Promise<ChangeOutcome[]> {
  const setup = changes.filter(
    (change) =>
      change.key === 'security.code_scanning_default_setup' ||
      change.key.startsWith('security.code_scanning.'),
  );
  if (setup.length === 0) return [];
  const toggled = setup.find((change) => change.key === 'security.code_scanning_default_setup');
  const body: CodeScanningBody = Object.assign(
    { state: toggled?.to === false ? 'not-configured' : 'configured' },
    ...setup.map((change) => change.payload?.codeScanning ?? {}),
  );
  let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
  try {
    await octokit.request('PATCH /repos/{owner}/{repo}/code-scanning/default-setup', {
      owner,
      repo,
      ...body,
    });
  } catch (error) {
    result = unmadeSetup(error);
  }
  return setup.map(({ id }) => ({ id, ...result }));
}

function unmadeSetup(error: unknown): UnattributedOutcome {
  if (errorStatus(error) === 409) {
    return {
      outcome: 'blocked',
      error: `another default setup is being configured, so run again later: ${describeError(error)}`,
      blockedCode: 'conflict.state',
    };
  }
  return productRefusal(error) ?? { outcome: 'failed', error: describeError(error) };
}

/** Send a request and report it for every change it makes. */
async function sendSetting(
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
  send: () => Promise<{ data?: unknown }>,
  kept: (answer: unknown) => boolean,
): Promise<ChangeOutcome[]> {
  let result: UnattributedOutcome | { outcome: 'applied' };
  try {
    const { data } = await send();
    result = kept(data) ? UNCHANGED : { outcome: 'applied' };
  } catch (error) {
    result = productRefusal(error) ?? unmadeInRepository(error);
  }
  return changes.map(({ id }) => ({ id, ...result }));
}

/** Whether the answer shows another Dependabot runner than the one sent. */
function runnerKept(sent: DependabotRunnerBody, answer: unknown): boolean {
  const held = (answer ?? {}) as {
    runner_type?: string;
    runner_labels?: string[];
    runner_group?: string | null;
  };
  if (held.runner_type === undefined) return false;
  if (held.runner_type !== sent.runner_type) return true;
  if (sent.runner_type === 'standard') return false;
  return (
    (held.runner_labels !== undefined &&
      held.runner_labels.join() !== sent.runner_labels?.join()) ||
    (held.runner_group !== undefined && (held.runner_group ?? null) !== (sent.runner_group ?? null))
  );
}

async function applyDependabotRunner(
  octokit: Octokit,
  owner: string,
  repo: string,
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Promise<ChangeOutcome[]> {
  const change = changes.find((candidate) => candidate.key === 'security.dependabot_runner');
  const body = change?.payload?.dependabotRunner;
  if (!change || !body) return [];
  return sendSetting(
    [change],
    () =>
      octokit.request('PUT /repos/{owner}/{repo}/dependabot/runner-settings', {
        owner,
        repo,
        ...body,
      }),
    (answer) => runnerKept(body, answer),
  );
}

/** Change the AI scans that differ with one request. */
async function applyAiScan(
  octokit: Octokit,
  owner: string,
  repo: string,
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Promise<ChangeOutcome[]> {
  const scans = changes.filter((change) => change.key.startsWith('security.ai_scan.'));
  if (scans.length === 0) return [];
  const body: AiScanBody = Object.assign(
    {},
    ...scans.map((change) => change.payload?.aiScan ?? {}),
  );
  return sendSetting(
    scans,
    () =>
      octokit.request('PATCH /repos/{owner}/{repo}/code-scanning/ai-scan', {
        owner,
        repo,
        ...body,
      }),
    (answer) => scanKept(body, answer),
  );
}

function setArchived(
  octokit: Octokit,
  owner: string,
  repo: string,
  archived: boolean,
): Promise<unknown> {
  return octokit.request('PATCH /repos/{owner}/{repo}', { owner, repo, archived });
}

/**
 * Send every GraphQL-only setting for one repository in a single mutation.
 *
 * Grouped for the same reason the repository PATCH is: they are fields of one
 * operation, so five of them cost one request. They succeed or fail together,
 * and the mutation is never retried — an ambiguous write is resolved by
 * observing, not by sending it again.
 *
 * The node id comes from the plan, which read it alongside the values it is
 * comparing against. A change that reached here without one was blocked at
 * planning time, so the guard here is a last resort rather than the report.
 */
async function applyMutationSettings(
  octokit: Octokit,
  changes: ReadonlyArray<PlannedChange<SettingsPayload>>,
): Promise<ChangeOutcome[]> {
  const mutated = changes.filter((change) => MUTATION_FIELDS[change.key] !== undefined);
  if (mutated.length === 0) return [];

  const input: Record<string, unknown> = {};
  for (const change of mutated) input[MUTATION_FIELDS[change.key] as string] = change.to;
  const repositoryId = mutated
    .map((change) => change.payload?.repositoryId)
    .find((id): id is string => typeof id === 'string');

  if (!repositoryId) {
    return mutated.map((change) => ({
      ...change,
      outcome: 'failed',
      error: 'no repository node id to address the mutation to',
    }));
  }

  const outcome = await graphqlRequest(
    octokit,
    UPDATE_REPOSITORY_MUTATION,
    { input: { repositoryId, ...input } },
    { attempts: 0, wait: async () => {} },
  );

  if (outcome.failures.length > 0) {
    const reason = outcome.failures
      .map((failure) => `${failure.kind}: ${failure.message}`)
      .join('; ');
    return mutated.map((change) => ({ ...change, outcome: 'failed', error: reason }));
  }
  return mutated.map((change) => ({ ...change, outcome: 'applied' }));
}

/**
 * Settings that must be sent alongside this one for GitHub to accept it, by
 * plan key. Empty for everything except the merge message defaults, which the
 * planner refuses outright when their companion was never declared — so a
 * change that reaches here either needs nothing or already carries it.
 */
function companionsOf(change: PlannedChange<SettingsPayload>): Record<string, unknown> {
  return change.payload?.requires ?? {};
}
