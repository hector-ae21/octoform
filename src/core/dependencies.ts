/**
 * Which planned operations depend on which others, and what that means when
 * one of them fails.
 *
 * Ordering alone was already handled, by writing the steps of `apply` in the
 * order they had to happen. That is enough right up until a step fails: the
 * sequence carries on regardless, so a ruleset naming the default branch is
 * still created after the rename that was supposed to give that branch its
 * name did not happen. The result is protection attached to a branch nobody
 * asked for, reported as applied.
 *
 * Modeling the edges instead of the sequence fixes both halves at once. The
 * order falls out of the graph, and a dependent whose prerequisite failed is
 * blocked rather than attempted — which is the same answer octoform already
 * gives whenever it cannot prove an operation is safe.
 *
 * The graph is owner-scoped because that is the widest thing an edge can
 * cross. A repository's ruleset can depend on that repository's rename; a
 * team's repository grant will depend on the team and the repository both
 * existing. Nothing depends on another account.
 */

import { RESOURCES } from '../resources/index.js';
import { ARCHIVE_KEY } from '../resources/settings/keys.js';
import type { Change, DependencyRule } from '../types/index.js';

export type { DependencyRule } from '../types/index.js';

/** Every edge between keys, as the resource families state them. */
export const DEPENDENCY_RULES: readonly DependencyRule[] = RESOURCES.requires;

/** Why a change was not attempted because the repository stayed archived. */
const STILL_ARCHIVED = 'the repository could not be unarchived, and an archived one refuses writes';

/** Why archiving was not attempted after something else failed. */
const WOULD_FREEZE_A_FAILURE =
  'archiving would have frozen the repository with a change that failed to apply';

/** The change that shows or hides a repository. */
const VISIBILITY_KEY = 'repo.visibility';

/** The keys of what protects a repository, which publishing waits for. */
const PROTECTIONS = ['rulesets.', 'branch_protection.', 'access.', 'environments.'];

/** The settings GitHub takes only on a public repository once they are turned on. */
const PUBLIC_ONCE_ON: ReadonlySet<string> = new Set([
  'security.secret_scanning',
  'security.secret_scanning_push_protection',
  'security.private_vulnerability_reporting',
  'security.code_scanning_default_setup',
  'security.secret_scanning_non_provider_patterns',
  'security.secret_scanning_ai_detection',
  'security.secret_scanning_delegated_alert_dismissal',
  'security.secret_scanning_delegated_bypass',
  'security.ai_scan.pull_requests',
  'security.ai_scan.repository',
  'security.ai_scan.scheduled',
]);

/** What is written to a public repository as a value, once it is public. */
const PUBLIC_ONCE_WRITTEN = [
  'security.code_scanning.',
  'security.secret_scanning_bypass_reviewers',
  'pages.',
];

/** The site of a repository, which creating waits for publication and removing does not. */
const SITE_KEY = 'pages';

/** The approval asked of fork pull requests, which only a public repository has. */
const FORK_APPROVAL_KEY = 'actions.fork_pull_requests.approval';

/** The selection of actions, sent as one, whose patterns apply to public repositories. */
const SELECTION = 'actions.selected_actions.';

/** Why a setting of a public repository was not sent to one that was not made public. */
const STILL_NOT_PUBLIC = 'GitHub takes it on a public repository, and this one was not made public';

/** Why a repository was not made public after something else failed. */
const WOULD_PUBLISH_UNPROTECTED =
  'the repository would have become public without a protection that failed to apply';

/**
 * Fill in each change's prerequisites from the rules, for one repository's
 * planned changes.
 *
 * Only prerequisites that are themselves planned count. A ruleset does not
 * depend on a rename nobody asked for, so a run that changes no branch name
 * produces no edges at all.
 *
 * Archiving is the exception the table cannot express, because which way the
 * edge points depends on the value rather than the key. Unarchiving has to
 * come first and everything else waits for it; archiving has to come last and
 * waits for everything else — otherwise a run could freeze a repository in a
 * state one of its own failed changes left behind.
 *
 * Making a repository public also depends on the value: it waits for the
 * changes to what protects it, so that it is never public before them. It does
 * not wait for one said to protect nothing, such as a secret of an environment,
 * nor for a blocked one, since some protections exist only on a public
 * repository.
 * What GitHub takes only on a public repository, its Pages site included,
 * waits in turn for a publication that is not blocked.
 *
 * @param changes - Every change planned for one repository.
 * @param rules - The edges to draw between them.
 * @param unprotecting - Ids of changes that protect nothing.
 */
export function withPrerequisites(
  changes: readonly Change[],
  rules: readonly DependencyRule[] = DEPENDENCY_RULES,
  unprotecting: ReadonlySet<string> = new Set(),
): Change[] {
  const byKey = new Map(changes.map((change) => [change.key, change.id]));
  const archive = changes.find((change) => change.key === ARCHIVE_KEY);
  const others = changes.filter((change) => change.key !== ARCHIVE_KEY).map((change) => change.id);

  const protections = changes
    .filter((change) => change.blocked === undefined)
    .filter((change) => PROTECTIONS.some((claim) => matches(change.key, claim)))
    .filter((change) => !unprotecting.has(change.id))
    .map((change) => change.id);

  const publication = changes.find((change) => publishes(change) && change.blocked === undefined);
  const patterns = changes.some((change) => change.key === `${SELECTION}patterns`);
  const needsPublic = ({ key, to, blocked }: Change): boolean =>
    blocked === undefined &&
    ((PUBLIC_ONCE_ON.has(key) && to === true) ||
      PUBLIC_ONCE_WRITTEN.some((claim) => matches(key, claim)) ||
      (key === SITE_KEY && to !== null) ||
      key === FORK_APPROVAL_KEY ||
      (patterns && key.startsWith(SELECTION)));

  return changes.map((change) => {
    const prerequisites = rules
      .filter((rule) => matches(change.key, rule.dependent) && byKey.has(rule.requires))
      .map((rule) => byKey.get(rule.requires) as string);

    if (publishes(change)) prerequisites.push(...protections);
    if (publication && needsPublic(change)) prerequisites.push(publication.id);
    if (archive?.to === true && change.key === ARCHIVE_KEY) prerequisites.push(...others);
    if (archive?.to === false && change.key !== ARCHIVE_KEY) prerequisites.push(archive.id);

    return {
      ...change,
      prerequisites: [...new Set(prerequisites)].filter((id) => id !== change.id),
    };
  });
}

/**
 * Order changes so nothing is attempted before what it depends on.
 *
 * A stable topological sort: changes with no outstanding prerequisite keep
 * their planned order, which is already deterministic, so two runs over
 * unchanged state still produce the same sequence. A cycle cannot arise from
 * the rules above, but if one ever did the remaining changes are appended in
 * planned order rather than dropped — losing an operation silently would be
 * worse than running it in a questionable order.
 *
 * @param changes - Changes carrying their prerequisites.
 */
export function orderByDependency(changes: readonly Change[]): Change[] {
  const pending = [...changes];
  const satisfied = new Set<string>();
  const ordered: Change[] = [];

  while (pending.length > 0) {
    const index = pending.findIndex((change) =>
      change.prerequisites.every((id) => satisfied.has(id) || !known(changes, id)),
    );
    if (index === -1) {
      ordered.push(...pending);
      break;
    }
    const [next] = pending.splice(index, 1);
    if (!next) break;
    satisfied.add(next.id);
    ordered.push(next);
  }

  return ordered;
}

/**
 * The reason this change must not be attempted, given what has already
 * failed, or `undefined` when nothing stands in its way.
 *
 * @param change - The change about to be attempted.
 * @param failed - Ids of changes that were attempted and did not succeed.
 * @param rules - The edges that explain why it waited.
 */
export function blockedByPrerequisite(
  change: Change,
  failed: ReadonlySet<string>,
  rules: readonly DependencyRule[] = DEPENDENCY_RULES,
): string | undefined {
  const unmet = change.prerequisites.find((id) => failed.has(id));
  if (unmet === undefined) return undefined;

  if (change.key === ARCHIVE_KEY) return `not attempted: ${WOULD_FREEZE_A_FAILURE}`;
  if (unmet.endsWith(`#${ARCHIVE_KEY}`)) return `not attempted: ${STILL_ARCHIVED}`;
  if (unmet.endsWith(`#${VISIBILITY_KEY}`)) return `not attempted: ${STILL_NOT_PUBLIC}`;
  if (publishes(change)) return `not attempted: ${WOULD_PUBLISH_UNPROTECTED}`;

  const rule = rules.find(
    (candidate) =>
      matches(change.key, candidate.dependent) &&
      (candidate.requires.endsWith('.')
        ? unmet.includes(`#${candidate.requires}`)
        : unmet.endsWith(candidate.requires)),
  );
  const because = rule?.because ?? 'an operation it depends on failed';
  return `not attempted: ${because}`;
}

function publishes(change: Change): boolean {
  return change.key === VISIBILITY_KEY && change.to === 'public';
}

function matches(key: string, dependent: string): boolean {
  return dependent.endsWith('.') ? key.startsWith(dependent) : key === dependent;
}

function known(changes: readonly Change[], id: string): boolean {
  return changes.some((change) => change.id === id);
}
