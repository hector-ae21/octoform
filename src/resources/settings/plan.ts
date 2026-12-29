/** Which changes close the difference between the declared settings and the stored ones. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { includesName, sameName } from '../../core/names.js';
import { CHANGED_BY_MUTATION, SCALAR_GROUPS } from './keys.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import type {
  Blocked,
  ChangeProposal,
  PolicySet,
  ReadCode,
  RepoDetail,
  Warned,
} from '../../types/index.js';

/**
 * Settings GitHub only exposes on a repository covered by Advanced Security.
 * Outside a public repository, an unreadable value for one of these is
 * explained by that alone.
 */
const ADVANCED_SECURITY_KEYS: ReadonlySet<string> = new Set([
  'security.secret_scanning',
  'security.secret_scanning_push_protection',
  'security.code_scanning_default_setup',
]);

/** Read failures that say no more than that the feature is not there. */
const EXPECTED_WITHOUT_ADVANCED_SECURITY: ReadonlySet<ReadCode> = new Set([
  'read.forbidden',
  'read.not-found',
  'read.incomplete',
]);

/**
 * Explain an unreadable value from evidence already in hand instead of
 * guessing at a commercial plan. Repository visibility is observed, so where it
 * settles the question the reason is stated outright, unless the read failed in
 * a way visibility does not explain. Otherwise the report says only what it
 * knows, and why the read failed is added to it.
 *
 * @param key - Fully qualified setting key, such as `security.secret_scanning`.
 * @param visibility - Observed repository visibility.
 * @param cause - The kind of failure of the read, when a request failed.
 */
function unreadableSetting(
  key: string,
  visibility: RepoDetail['visibility'],
  cause: ReadCode | undefined,
): Blocked {
  if (
    visibility !== 'public' &&
    ADVANCED_SECURITY_KEYS.has(key) &&
    (cause === undefined || EXPECTED_WITHOUT_ADVANCED_SECURITY.has(cause))
  ) {
    const setting = key.slice(key.indexOf('.') + 1).replaceAll('_', ' ');
    return blockedBy(
      'unsupported.plan',
      `${setting} is not available on a ${visibility} repository without Advanced Security`,
    );
  }
  return blockedBy(
    'read.incomplete',
    'current value could not be read, so the change was not attempted',
  );
}

/**
 * A consequence this change carries that GitHub will not report.
 *
 * Turning the code scanning default setup on makes GitHub refuse every SARIF
 * upload from an advanced CodeQL workflow in the same repository. Neither side
 * fails: the setting applies, and the workflow keeps running and silently stops
 * publishing. Since the workflows were already read, the plan can say so first.
 *
 * @param key - Fully qualified setting key.
 * @param wanted - The declared value.
 * @param visibility - Observed repository visibility.
 * @param workflows - The workflows that upload code scanning results, when read.
 */
function consequenceOf(
  key: string,
  wanted: unknown,
  visibility: RepoDetail['visibility'],
  workflows: string[] | undefined,
): Warned | undefined {
  /**
   * GitHub reports `internal` as a visibility but will not accept it back, so
   * leaving it is a decision the configuration cannot reverse later.
   */
  if (key === 'repo.visibility' && visibility === 'internal') {
    return warnedBy(
      'change.irreversible',
      `the repository is internal, and GitHub does not accept "internal" as a visibility to set, so changing this cannot be undone by changing the configuration back`,
    );
  }

  if (key !== 'security.code_scanning_default_setup' || wanted !== true) return undefined;

  if (workflows === undefined) {
    return warnedBy(
      'read.incomplete',
      'workflow files could not be read, so an advanced CodeQL workflow that this would disable is unknown',
    );
  }
  if (workflows.length === 0) return undefined;

  return warnedBy(
    'workflow.affected',
    `${workflows.join(', ')} upload code scanning results, and GitHub refuses those uploads while the default setup is configured`,
  );
}

/**
 * Message defaults GitHub refuses on their own: it rejects a request that sets
 * one without also stating the matching title, which would fail every other
 * setting bundled into the same request along with it.
 *
 * Keyed by the setting that needs company, valued with the key in the same
 * group that has to accompany it. The accompanying value is taken from the
 * policy, never from the repository: sending the observed title instead would
 * let a plan made before somebody edited that title quietly put the old one
 * back — a change nobody declared and no report mentioned.
 */
const REQUIRES_COMPANION: Record<string, string> = {
  'merge.squash_message': 'squash_title',
  'merge.merge_commit_message': 'merge_commit_title',
};

/**
 * Keys inside a scalar group that {@link planScalars} must leave alone,
 * because a function of their own plans them.
 *
 * `repo.rename_from` names no setting at all — it guards another key. And a
 * rename has to be compared against that guard before it becomes a change, so
 * `repo.name` is planned beside it rather than as an ordinary value.
 */
const PLANNED_ELSEWHERE: ReadonlySet<string> = new Set([
  'repo.name',
  'repo.rename_from',
  'security.code_scanning',
  'security.dependabot_runner',
  'security.ai_scan',
  'security.secret_scanning_bypass_reviewers',
]);

/** A text without the newlines it ends with, such as a YAML block leaves. */
const withoutTrailingNewlines = (written: string): string => written.replace(/[\r\n]+$/, '');

/** Topics as GitHub stores them: in lowercase, each one once. */
function storedTopics(topics: readonly string[]): string[] {
  return [...new Set(topics.map((topic) => topic.toLowerCase()))];
}

/** A declared value in the form GitHub stores it. */
function storedForm(key: string, written: unknown): unknown {
  if (key === 'repo.topics') return storedTopics(written as string[]);
  if (key === 'repo.description' && typeof written === 'string') {
    return withoutTrailingNewlines(written);
  }
  return written;
}

export function planScalars(
  repo: RepoDetail,
  policy: PolicySet,
  workflows: string[] | undefined,
  changes: ChangeProposal[],
): void {
  for (const group of SCALAR_GROUPS) {
    const declared = policy[group] as Record<string, unknown> | undefined;
    if (!declared) continue;

    for (const [name, written] of Object.entries(declared)) {
      if (!isManaged(written)) continue;

      const key = `${group}.${name}`;
      if (PLANNED_ELSEWHERE.has(key)) continue;
      const wanted = storedForm(key, written);
      const current = repo.settings[key];

      if (current === undefined) {
        changes.push({
          key,
          from: current,
          to: wanted,
          ...blockedBy('unsupported.setting', 'not a setting octoform knows about'),
        });
        continue;
      }
      if (current === UNREADABLE) {
        changes.push({
          key,
          from: current,
          to: wanted,
          ...unreadableSetting(key, repo.visibility, repo.readFailures?.[key]?.code),
        });
        continue;
      }
      if (same(current, wanted)) continue;

      if (key === 'repo.description' && typeof wanted === 'string' && /\p{Cc}/u.test(wanted)) {
        changes.push({
          key,
          from: current,
          to: wanted,
          ...blockedBy(
            'declaration.invalid',
            'a "description" with a newline or another control character, which GitHub refuses',
          ),
        });
        continue;
      }

      const enforcement = repo.enforced?.[key];
      if (enforcement !== undefined) {
        changes.push({
          key,
          from: current,
          to: wanted,
          ...blockedBy('unsupported.enforced', enforcement),
        });
        continue;
      }

      if (CHANGED_BY_MUTATION.has(key)) {
        changes.push({
          key,
          from: current,
          to: wanted,
          ...(repo.nodeId
            ? { payload: { repositoryId: repo.nodeId } }
            : blockedBy(
                'read.incomplete',
                "could not read the repository's GraphQL identity, which its mutation needs",
              )),
        });
        continue;
      }

      const companion = REQUIRES_COMPANION[key];
      if (companion) {
        const value = declared[companion];
        if (!isManaged(value)) {
          changes.push({
            key,
            from: current,
            to: wanted,
            ...blockedBy(
              'declaration.missing',
              `GitHub rejects this unless ${group}.${companion} is declared alongside it`,
            ),
          });
          continue;
        }
        changes.push({
          key,
          from: current,
          to: wanted,
          payload: { requires: { [`${group}.${companion}`]: value } },
        });
        continue;
      }

      const consequence = consequenceOf(key, wanted, repo.visibility, workflows);
      changes.push({
        key,
        from: current,
        to: wanted,
        ...warnedIf(consequence),
      });
    }
  }
}

/**
 * Renaming the repository itself.
 *
 * `rename_from` is required rather than optional, which is where this differs
 * from the default-branch rename. A policy layer is shared: `repo.name` on its
 * own, declared under `defaults` or a type, would ask for every repository
 * that layer covers to be given the same name. Naming what is being renamed
 * from is what keeps the change addressed at one repository, wherever it was
 * written.
 *
 * The rename is also the one change that invalidates the configuration that
 * asked for it, since repositories are declared under `repos.<name>`. That is
 * attached as a warning: it happens, and the file needs an edit afterwards.
 */
export function planRename(repo: RepoDetail, policy: PolicySet, changes: ChangeProposal[]): void {
  const wanted = policy.repo?.name;
  if (!isManaged(wanted)) return;

  const current = repo.name;
  if (current === wanted) return;

  const renameFrom = policy.repo?.rename_from;
  /** Another spelling of the same name is a rename only when it is asked for. */
  if (sameName(current, wanted) && !(isManaged(renameFrom) && renameFrom.includes(current))) return;
  if (!isManaged(renameFrom)) {
    changes.push({
      key: 'repo.name',
      from: current,
      to: wanted,
      ...blockedBy(
        'declaration.missing',
        'a repository rename must declare repo.rename_from, so that a shared policy layer cannot rename every repository it covers',
      ),
    });
    return;
  }
  if (!includesName(renameFrom, current)) {
    changes.push({
      key: 'repo.name',
      from: current,
      to: wanted,
      ...blockedBy(
        'conflict.current-name',
        `current name "${current}" is not in rename_from (${renameFrom.join(', ')})`,
      ),
    });
    return;
  }

  changes.push({
    key: 'repo.name',
    from: current,
    to: wanted,
    ...warnedBy(
      'rename.configuration',
      `repositories are declared under repos.<name>, so the entry for "${current}" will stop matching once this is applied`,
    ),
  });
}

function same(current: unknown, wanted: unknown): boolean {
  if (Array.isArray(current) && Array.isArray(wanted)) {
    if (current.length !== wanted.length) return false;
    const a = [...current].map(String).sort();
    const b = [...wanted].map(String).sort();
    return a.every((value, index) => value === b[index]);
  }
  if ((current === '' || current === null) && (wanted === '' || wanted === null)) return true;
  return current === wanted;
}
