/** Sending the changes of a repository's environments. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey, sameName } from '../../core/names.js';
import { errorStatus } from '../../transports/errors.js';
import { attempt, describeError } from '../outcomes.js';
import { SecretUnavailable, secretSender } from '../secrets.js';
import { sendVariable } from '../variables.js';
import type { SecretSender } from '../secrets.js';
import {
  ENVIRONMENT_PATH,
  ENVIRONMENT_SECRETS_PATH,
  ENVIRONMENT_VARIABLES_PATH,
  PATTERNS_PATH,
  RULES_PATH,
} from './endpoints.js';
import { readAvailableApps } from './read.js';
import { resolveTeam, resolveUser } from './reviewers.js';
import type {
  ChangeOutcome,
  EnvironmentPolicy,
  EnvironmentProtection,
  PlannedChange,
  ResourceScopes,
} from '../../types/index.js';

/** A change of an environment itself. */
interface OwnPayload {
  environment: EnvironmentPolicy;
  /** What the environment enforced, sent back where the policy is silent. */
  keep?: EnvironmentProtection;
  /** The reviewer ids already known, keyed by `user:<login>` or `team:<slug>`. */
  reviewer_ids?: Record<string, number>;
}

/** A change of one thing an environment holds, named by the environment it is `on`. */
type PartPayload =
  | { on: string; pattern: { type: 'branch' | 'tag'; name: string }; id?: number }
  | { on: string; app: { slug: string; id?: number } }
  | { on: string; rule: number }
  | { on: string; variable: string }
  | { on: string; secret: string };

export type EnvironmentPayload = OwnPayload | PartPayload;

/** A change that cannot be made, which is not a failure to make it. */
class Unavailable extends Error {}

export async function applyEnvironments(
  { octokit, owner, repo }: ResourceScopes['repository']['write'],
  changes: ReadonlyArray<PlannedChange<EnvironmentPayload>>,
): Promise<ChangeOutcome[]> {
  const sendSecret = secretSender(octokit);
  const outcomes: ChangeOutcome[] = [];
  for (const change of changes) {
    let unavailable: Unavailable | SecretUnavailable | undefined;
    const outcome = await attempt(change, async () => {
      const { payload } = change;
      if (!payload) throw new Error('no environment to change');
      try {
        if ('environment' in payload) await sendEnvironment(octokit, owner, repo, change, payload);
        else await sendPart(octokit, sendSecret, owner, repo, change, payload);
      } catch (error) {
        if (error instanceof Unavailable || error instanceof SecretUnavailable) unavailable = error;
        throw error;
      }
    });
    outcomes.push(
      unavailable
        ? {
            id: change.id,
            outcome: 'blocked',
            error: describeError(unavailable),
            blockedCode:
              unavailable instanceof SecretUnavailable
                ? 'secret.unavailable'
                : 'reference.not-found',
          }
        : outcome,
    );
  }
  return outcomes;
}

async function sendEnvironment(
  octokit: Octokit,
  owner: string,
  repo: string,
  change: PlannedChange<EnvironmentPayload>,
  { environment, keep, reviewer_ids: ids = {} }: OwnPayload,
): Promise<void> {
  const params = { owner, repo, environment_name: environment.name };
  if (change.operation === 'delete') {
    const remove: string = `DELETE ${ENVIRONMENT_PATH}`;
    await octokit.request(remove, params);
    return;
  }

  const reviewers: Array<{ type: 'User' | 'Team'; id: number }> = [];
  for (const login of environment.reviewers ?? []) {
    const id = ids[`user:${nameKey(login)}`] ?? (await resolveUser(octokit, login));
    reviewers.push({ type: 'User', id });
  }
  for (const slug of environment.team_reviewers ?? []) {
    const id = ids[`team:${nameKey(slug)}`] ?? (await resolveTeam(octokit, owner, slug));
    reviewers.push({ type: 'Team', id });
  }

  const { prevent_self_review: selfReview, wait_minutes: wait, deploy_from: source } = environment;
  /** What no policy writes is sent back, so the result does not depend on GitHub keeping it. */
  const body: Record<string, unknown> = {
    reviewers,
    ...keep,
    ...(typeof selfReview === 'boolean' ? { prevent_self_review: selfReview } : {}),
    ...(typeof wait === 'number' ? { wait_timer: wait } : {}),
    ...(source === undefined || source === null
      ? {}
      : { deployment_branch_policy: branchPolicy(source) }),
  };
  const write: string = `PUT ${ENVIRONMENT_PATH}`;
  await octokit.request(write, { ...params, ...body });
}

function branchPolicy(
  source: NonNullable<EnvironmentPolicy['deploy_from']>,
): EnvironmentProtection['deployment_branch_policy'] {
  if (source === 'any') return null;
  const protectedBranches = source === 'protected_branches';
  return {
    protected_branches: protectedBranches,
    custom_branch_policies: !protectedBranches,
  };
}

async function sendPart(
  octokit: Octokit,
  sendSecret: SecretSender,
  owner: string,
  repo: string,
  change: PlannedChange<EnvironmentPayload>,
  payload: PartPayload,
): Promise<void> {
  const params = { owner, repo, environment_name: payload.on };

  if ('secret' in payload) {
    await sendSecret(ENVIRONMENT_SECRETS_PATH, params, change, payload.secret);
  } else if ('variable' in payload) {
    await sendVariable(octokit, ENVIRONMENT_VARIABLES_PATH, params, change, payload.variable);
  } else if ('pattern' in payload) {
    if (change.operation !== 'delete') {
      const create: string = `POST ${PATTERNS_PATH}`;
      await octokit.request(create, { ...params, ...pattern(payload.pattern) });
      return;
    }
    const remove: string = `DELETE ${PATTERNS_PATH}/{branch_policy_id}`;
    try {
      await octokit.request(remove, { ...params, branch_policy_id: payload.id });
    } catch (error) {
      if (errorStatus(error) !== 404) throw error;
    }
  } else if ('rule' in payload) {
    const remove: string = `DELETE ${RULES_PATH}/{protection_rule_id}`;
    await octokit.request(remove, { ...params, protection_rule_id: payload.rule });
  } else {
    const id = payload.app.id ?? (await availableApp(octokit, params, payload.app.slug));
    const enable: string = `POST ${RULES_PATH}`;
    await octokit.request(enable, { ...params, integration_id: id });
  }
}

function pattern({ name, type }: { name: string; type: 'branch' | 'tag' }): {
  name: string;
  type: 'branch' | 'tag';
} {
  return { name, type };
}

async function availableApp(
  octokit: Octokit,
  params: Record<string, string>,
  slug: string,
): Promise<number> {
  const available = await readAvailableApps(octokit, params);
  if (available === UNREADABLE) {
    throw new Error('could not read the Apps that can guard this environment');
  }
  const found = available.find((app) => sameName(app.slug, slug));
  if (!found) throw new Unavailable(`no App by the slug "${slug}" can guard this environment`);
  return found.id;
}
