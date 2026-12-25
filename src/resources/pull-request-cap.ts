/** The pull request creation cap, which a repository and an organization hold alike. */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../config/resolve.js';
import { UNREADABLE } from '../config/sentinels.js';
import { errorStatus } from '../transports/errors.js';
import { blockedBy, warnedBy, warnedIf } from './diagnostics.js';
import { describeError } from './outcomes.js';
import type { Draft } from './drafts.js';
import type {
  ExistingPullRequestCap,
  OnReadError,
  PlannedChange,
  PullRequestCapPolicy,
  UnattributedOutcome,
} from '../types/index.js';

/** The field of the request each key of the policy is sent as. */
const FIELDS = {
  enabled: 'enabled',
  max_open: 'max_open_pull_requests',
  include_drafts: 'include_drafts',
} as const satisfies Record<keyof PullRequestCapPolicy, keyof ExistingPullRequestCap>;

/** What a change of the cap carries: the request needs `enabled` even when it does not change. */
export interface PullRequestCapPayload {
  kind: 'cap';
  enabled: boolean;
  set: Partial<ExistingPullRequestCap>;
}

/** Whether GitHub answered that it does not offer this here. */
const unoffered = (status: number | undefined): boolean => status === 404 || status === 405;

/** The reason of a change GitHub does not offer the means for. */
export function notOffered(held: string): ReturnType<typeof blockedBy> {
  return blockedBy('unsupported.setting', `GitHub does not offer ${held} here`);
}

/** A read of the cap or its bypass list: `false` when GitHub does not offer it. */
export async function readCapResource<Held>(
  read: () => Promise<Held | undefined>,
  onError: OnReadError,
): Promise<Held | false | typeof UNREADABLE> {
  try {
    return (await read()) ?? UNREADABLE;
  } catch (error) {
    if (unoffered(errorStatus(error))) return false;
    onError(error);
    return UNREADABLE;
  }
}

/** The cap as answered, or nothing when a field is missing. */
export async function fetchCap(
  octokit: Octokit,
  route: string,
  parameters: Record<string, string>,
): Promise<ExistingPullRequestCap | undefined> {
  const { data } = await octokit.request(route, parameters);
  const held = data as ExistingPullRequestCap;
  return Object.values(FIELDS).every((field) => held[field] !== undefined) ? held : undefined;
}

/**
 * Whether writing the value lets more pull requests be open. Without what is
 * stored, a value counts when it could.
 */
function loosens(name: string, wanted: unknown, held: ExistingPullRequestCap | undefined): boolean {
  if (name === 'max_open') {
    return held !== undefined && (wanted as number) > held.max_open_pull_requests;
  }
  return wanted === false;
}

export function planPullRequestCap(
  prefix: string,
  declared: PullRequestCapPolicy,
  held: ExistingPullRequestCap | false | typeof UNREADABLE,
  draft: Draft,
): void {
  for (const [name, field] of Object.entries(FIELDS)) {
    const wanted = declared[name as keyof PullRequestCapPolicy];
    if (!isManaged(wanted)) continue;
    const key = `${prefix}${name}`;
    const known = held === UNREADABLE || held === false ? undefined : held;
    const risk = loosens(name, wanted, known) ? 'sensitive' : 'normal';
    if (held === UNREADABLE || held === false) {
      draft(key, held === false ? null : UNREADABLE, wanted, {
        risk,
        operation: 'update',
        ...(held === false
          ? notOffered('the pull request creation cap')
          : blockedBy('read.incomplete', 'could not read the pull request creation cap')),
      });
      continue;
    }
    if (held[field] === wanted) continue;
    const idle = name === 'max_open' && !(declared.enabled ?? held.enabled);
    draft<PullRequestCapPayload>(key, held[field], wanted, {
      risk,
      operation: 'update',
      payload: { kind: 'cap', enabled: held.enabled, set: { [field]: wanted } },
      ...warnedIf(
        idle
          ? warnedBy(
              'pull-request-cap.disabled',
              'the cap is off, so this number limits nothing until it is enabled',
            )
          : undefined,
      ),
    });
  }
}

/** A refusal saying GitHub does not offer what was written, or what `otherwise` makes of it. */
export function unmadeCap(
  error: unknown,
  otherwise: (error: unknown) => UnattributedOutcome,
): UnattributedOutcome {
  return unoffered(errorStatus(error))
    ? { outcome: 'blocked', error: describeError(error), blockedCode: 'unsupported.setting' }
    : otherwise(error);
}

/** The one request that makes every change of the cap. */
export function pullRequestCapBody(
  changes: ReadonlyArray<PlannedChange<{ kind: string }>>,
): Record<string, unknown> {
  const payloads = changes.map(({ payload }) => payload as PullRequestCapPayload);
  return Object.assign({ enabled: payloads[0]?.enabled }, ...payloads.map(({ set }) => set));
}
