/**
 * The options of the code scanning default setup, the Dependabot runner, the AI
 * scans and the reviewers of the push protection bypass, which are not single
 * values of the repository.
 */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { planAiScan } from '../ai-scan.js';
import { blockedBy } from '../diagnostics.js';
import type {
  Blocked,
  BypassReviewer,
  BypassReviewerLookup,
  BypassReviewerPolicy,
  ChangeProposal,
  CodeScanningBody,
  CodeScanningPolicy,
  CodeScanningRunnerPolicy,
  DependabotRunnerBody,
  DependabotRunnerPolicy,
  ExistingDependabotRunner,
  PlanOptions,
  PolicySet,
  RepoDetail,
  Risk,
  SettingsPayload,
} from '../../types/index.js';

const SETUP = 'security.code_scanning_default_setup';
const BYPASS = 'security.secret_scanning_delegated_bypass';
const REVIEWERS = 'security.secret_scanning_bypass_reviewers';

type Proposals = Array<ChangeProposal<SettingsPayload>>;

const unread = (what: string): Blocked => blockedBy('read.incomplete', `could not read ${what}`);

/**
 * Why something that needs a protection cannot be changed, when it cannot: the
 * protection is neither declared on nor stored as on.
 *
 * @param key - The setting key of the protection.
 */
function needed(key: string, declared: unknown, target: RepoDetail): Blocked | undefined {
  const name = key.replace('security.', '');
  /** A type read at run time can combine what loading would refuse. */
  if (declared === false) return blockedBy('declaration.invalid', `${name} is declared false`);
  if (declared === true) return undefined;
  const stored = target.settings[key];
  if (stored === true) return undefined;
  if (stored === false) {
    return blockedBy('declaration.missing', `declare ${name}: true`);
  }
  return unread('whether what these belong to is on');
}

const runnerText = ({ type, label }: CodeScanningRunnerPolicy): string =>
  type === 'labeled' ? `labeled ${label ?? ''}` : type;

const sameSet = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((entry) => second.includes(entry));

/** One field of the default setup, as it is stored and as it is wanted. */
interface Option {
  name: string;
  from: unknown;
  to: unknown;
  /** Whether the stored value could not be read. */
  unreadable: boolean;
  same: boolean;
  /** Whether less would be analyzed. */
  loosens: boolean;
  body: CodeScanningBody;
}

/** @param stored - The options of a configured setup, or nothing when there is none. */
function options(wanted: CodeScanningPolicy, target: RepoDetail, configured: boolean): Option[] {
  const stored = configured ? target.codeScanning : undefined;
  const found: Option[] = [];
  const add = (option: Omit<Option, 'unreadable'>): void => {
    const unreadable = configured && option.from === undefined;
    found.push({ ...option, unreadable, from: option.from ?? (unreadable ? UNREADABLE : null) });
  };
  const { languages, query_suite: suite, threat_model: threat, runner } = wanted;
  if (isManaged(languages)) {
    const held = stored?.languages;
    add({
      name: 'languages',
      from: held,
      to: languages,
      same: held !== undefined && sameSet(held, languages),
      loosens: held?.some((language) => !(languages as string[]).includes(language)) ?? false,
      body: { languages },
    });
  }
  if (isManaged(suite)) {
    const held = stored?.query_suite;
    add({
      name: 'query_suite',
      from: held,
      to: suite,
      same: held === suite,
      loosens: held === 'extended',
      body: { query_suite: suite },
    });
  }
  if (isManaged(threat)) {
    const held = stored?.threat_model;
    add({
      name: 'threat_model',
      from: held,
      to: threat,
      same: held === threat,
      loosens: held === 'remote_and_local',
      body: { threat_model: threat },
    });
  }
  if (isManaged(runner)) {
    const held = stored?.runner_type
      ? runnerText({ type: stored.runner_type, label: stored.runner_label ?? '' })
      : undefined;
    add({
      name: 'runner',
      from: held,
      to: runnerText(runner),
      same: held === runnerText(runner),
      loosens: false,
      body: {
        runner_type: runner.type,
        ...(runner.type === 'labeled' ? { runner_label: runner.label } : {}),
        ...(runner.type === 'standard' && stored?.runner_label ? { runner_label: null } : {}),
      },
    });
  }
  return found;
}

/** @param refused - Why the setup itself cannot be read or changed, when it cannot. */
function planCodeScanning(
  declared: NonNullable<PolicySet['security']>,
  target: RepoDetail,
  refused: Blocked | undefined,
  changes: Proposals,
): void {
  const wanted = declared.code_scanning;
  if (!wanted) return;
  const configured = target.settings[SETUP] === true;
  const blocked = refused ?? needed(SETUP, declared.code_scanning_default_setup, target);
  for (const option of options(wanted, target, configured)) {
    const { name, from, to, unreadable, same, loosens, body } = option;
    if (same && blocked === undefined) continue;
    const pending =
      name === 'languages' && target.codeScanning?.languagesPending
        ? blockedBy('read.incomplete', 'GitHub lists the languages when the first analysis ends')
        : undefined;
    const held = blocked ?? pending ?? (unreadable ? unread(`the stored ${name}`) : undefined);
    changes.push({
      key: `security.code_scanning.${name}`,
      from,
      to,
      operation: 'update',
      risk: loosens ? 'sensitive' : 'normal',
      ...(held ?? { payload: { codeScanning: body } }),
    });
  }
}

const dependabotText = ({ type, label, group }: ExistingDependabotRunner): string =>
  type === 'labeled' ? `labeled ${label ?? ''}${group ? ` in group ${group}` : ''}` : type;

function dependabotBody({ type, label, group }: DependabotRunnerPolicy): DependabotRunnerBody {
  if (type === 'standard') return { runner_type: type };
  return {
    runner_type: type,
    runner_labels: [label ?? ''],
    ...(group ? { runner_group: group } : {}),
  };
}

/** Why labeled runners do not apply to a repository, when they do not. */
function unlabeled(visibility: unknown, held: ExistingDependabotRunner): Blocked | undefined {
  if (visibility === 'public') {
    return blockedBy(
      'unsupported.visibility',
      'labeled Dependabot runners do not apply to a public repository, which uses standard ones',
    );
  }
  return held.actionsDisabled
    ? blockedBy(
        'unsupported.value',
        'labeled Dependabot runners do not apply while GitHub Actions is disabled',
      )
    : undefined;
}

/**
 * @param visibility - The visibility the repository has once the run has
 *   written it.
 */
function planDependabotRunner(
  wanted: DependabotRunnerPolicy,
  held: ExistingDependabotRunner | undefined,
  visibility: unknown,
  changes: Proposals,
): void {
  const change = {
    key: 'security.dependabot_runner',
    to: dependabotText(wanted),
    operation: 'update' as const,
    risk: 'normal' as const,
  };
  if (!held) {
    changes.push({ ...change, from: UNREADABLE, ...unread('the Dependabot runner') });
    return;
  }
  const from = dependabotText(held);
  const same =
    held.type === wanted.type &&
    (wanted.type === 'standard' ||
      (held.label === wanted.label && (held.group ?? null) === (wanted.group ?? null)));
  if (same) return;
  const blocked = wanted.type === 'labeled' ? unlabeled(visibility, held) : undefined;
  changes.push({
    ...change,
    from,
    ...(blocked ?? { payload: { dependabotRunner: dependabotBody(wanted) } }),
  });
}

/** The name under which a declared reviewer is looked up. */
export const reviewerReference = ({ team, role }: BypassReviewerPolicy): string =>
  team === undefined ? `role:${role ?? ''}` : `team:${team}`;

const reviewerText = (who: string, mode: string): string => `${who} (${mode.toLowerCase()})`;

/** Teams and roles are numbered apart, so the kind belongs to the identity. */
const identity = ({ reviewer_type, reviewer_id }: BypassReviewer): string =>
  `${reviewer_type}:${reviewer_id}`;

function storedText(reviewer: BypassReviewer, lookup: BypassReviewerLookup): string {
  const { reviewer_type: type, reviewer_id: id, mode } = reviewer;
  const [named] =
    Object.entries(lookup.ids).find(
      ([key, held]) => held === id && key.startsWith(`${type.toLowerCase()}:`),
    ) ?? [];
  const role = type === 'ROLE' ? lookup.roles[String(id)] : undefined;
  const who =
    named?.replace(':', ' ') ?? (role ? `role ${role}` : `${type.toLowerCase()} id ${id}`);
  return reviewerText(who, mode);
}

function planBypassReviewers(
  declared: NonNullable<PolicySet['security']>,
  target: RepoDetail,
  lookup: BypassReviewerLookup | typeof UNREADABLE,
  ownerKind: PlanOptions['ownerKind'],
  refused: Blocked | undefined,
  changes: Proposals,
): void {
  const wanted = declared.secret_scanning_bypass_reviewers;
  if (!isManaged(wanted)) return;
  const described = wanted
    .map((entry) =>
      reviewerText(reviewerReference(entry).replace(':', ' '), entry.mode ?? 'always'),
    )
    .sort();
  const block = (from: unknown, blocked: Blocked): void => {
    changes.push({ key: REVIEWERS, from, to: described, operation: 'update', ...blocked });
  };
  if (ownerKind === 'user') {
    block(
      null,
      blockedBy('unsupported.owner-kind', 'a personal account has no teams or organization roles'),
    );
    return;
  }
  const blocked = refused ?? needed(BYPASS, declared.secret_scanning_delegated_bypass, target);
  if (blocked) {
    block(UNREADABLE, blocked);
    return;
  }
  if (lookup === UNREADABLE) {
    block(UNREADABLE, unread('the teams and roles to name as reviewers'));
    return;
  }

  const reviewers: BypassReviewer[] = [];
  for (const entry of wanted) {
    const id = lookup.ids[reviewerReference(entry)];
    const who = reviewerReference(entry).replace(':', ' ');
    if (id === null) {
      block(UNREADABLE, blockedBy('reference.not-found', `there is no ${who}`));
      return;
    }
    if (id === undefined) {
      block(UNREADABLE, unread(`the ${who}`));
      return;
    }
    reviewers.push({
      reviewer_id: id,
      reviewer_type: entry.team === undefined ? 'ROLE' : 'TEAM',
      mode: entry.mode === 'exempt' ? 'EXEMPT' : 'ALWAYS',
    });
  }

  /** A bypass that is off may answer without the reviewers it has none of. */
  const stored = target.bypassReviewers ?? (target.settings[BYPASS] === false ? [] : undefined);
  if (stored === undefined) {
    block(UNREADABLE, unread('the reviewers of the bypass'));
    return;
  }
  const held = new Map(stored.map((entry) => [identity(entry), entry.mode]));
  const loosens = reviewers.some((entry) => {
    const mode = held.get(identity(entry));
    return mode === undefined || (mode !== entry.mode && entry.mode === 'EXEMPT');
  });
  const unchanged =
    reviewers.length === stored.length &&
    reviewers.every((entry) => held.get(identity(entry)) === entry.mode);
  if (unchanged) return;

  const risk: Risk = loosens ? 'sensitive' : 'normal';
  changes.push({
    key: REVIEWERS,
    from: stored.map((entry) => storedText(entry, lookup)).sort(),
    to: described,
    operation: 'update',
    risk,
    payload: { reviewers },
  });
}

/**
 * Plan what belongs to the default setup, to Dependabot, to the AI scans and to
 * the bypass.
 *
 * @param changes - What the single values planned, which tells whether the
 *   protection these belong to can be changed.
 */
export function planSecurity(
  declared: NonNullable<PolicySet['security']>,
  target: RepoDetail,
  lookup: BypassReviewerLookup | typeof UNREADABLE,
  ownerKind: PlanOptions['ownerKind'],
  changes: Proposals,
): void {
  const refusalOf = (key: string): Blocked | undefined => {
    const change = changes.find((proposal) => proposal.key === key);
    return change?.blocked === undefined
      ? undefined
      : { blocked: change.blocked, blockedCode: change.blockedCode };
  };
  planCodeScanning(declared, target, refusalOf(SETUP), changes);
  if (isManaged(declared.dependabot_runner)) {
    const published = changes.find(
      ({ key, blocked }) => key === 'repo.visibility' && blocked === undefined,
    );
    planDependabotRunner(
      declared.dependabot_runner,
      target.dependabotRunner,
      published?.to ?? target.visibility,
      changes,
    );
  }
  for (const { payload, ...change } of planAiScan(
    'security.ai_scan.',
    declared.ai_scan ?? {},
    target.aiScan,
  )) {
    changes.push({ ...change, ...(payload ? { payload: { aiScan: payload } } : {}) });
  }
  planBypassReviewers(declared, target, lookup, ownerKind, refusalOf(BYPASS), changes);
}
