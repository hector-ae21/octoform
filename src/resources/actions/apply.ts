/** Sending the Actions configuration of a repository. */

import type { Octokit } from '@octokit/rest';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { describeError } from '../outcomes.js';
import { SecretUnavailable, secretSender } from '../secrets.js';
import type { SecretSender } from '../secrets.js';
import { sendVariable } from '../variables.js';
import {
  OIDC_SUBJECT,
  PERMISSIONS,
  SECRETS_PATH,
  SELECTED_ACTIONS,
  VARIABLES_PATH,
  storedFields,
} from './endpoints.js';
import type { ChangeOutcome, PlannedChange, ResourceScopes } from '../../types/index.js';

/** Where an Actions change is written. */
export interface ActionsPayload {
  path: string;
  /** The field of the endpoint's body the change sets. */
  field?: string;
  /**
   * The fields the endpoint held, sent back because its update replaces them.
   * Absent when they can be read only once the changes before this one are made.
   */
  keep?: Record<string, unknown>;
  /** The name of the variable the change is about. */
  variable?: string;
  /** The name of the secret the change is about. */
  secret?: string;
}

type ActionsChange = PlannedChange<ActionsPayload>;

/**
 * One request for each endpoint, carrying all its changes, and one for each
 * variable and each secret. The changes of a request share its outcome.
 */
export async function applyActions(
  { octokit, owner, repo }: ResourceScopes['repository']['write'],
  changes: readonly ActionsChange[],
): Promise<ChangeOutcome[]> {
  const requests = new Map<string, ActionsChange[]>();
  for (const change of changes) {
    const { variable, secret, path } = change.payload ?? {};
    const group = (variable ?? secret) === undefined ? path : change.id;
    const list = requests.get(group ?? change.id) ?? [];
    list.push(change);
    requests.set(group ?? change.id, list);
  }

  const sendSecret = secretSender(octokit);
  const outcomes: ChangeOutcome[] = [];
  for (const group of requests.values()) {
    try {
      await send(octokit, sendSecret, owner, repo, group);
      outcomes.push(...group.map(({ id }) => ({ id, outcome: 'applied' as const })));
    } catch (error) {
      const result = unmade(error);
      outcomes.push(...group.map(({ id }) => ({ id, ...result })));
    }
  }
  return outcomes;
}

/** What became of the changes of a request that was not made. */
function unmade(error: unknown) {
  if (error instanceof SecretUnavailable) {
    return {
      outcome: 'blocked' as const,
      error: describeError(error),
      blockedCode: 'secret.unavailable' as const,
    };
  }
  return refusedByOwner(error)
    ? {
        outcome: 'blocked' as const,
        error: `GitHub does not let this repository set it: ${describeError(error)}`,
        blockedCode: 'unsupported.enforced' as const,
      }
    : { outcome: 'failed' as const, error: describeError(error) };
}

/** A setting an organization or enterprise fixes is refused with a conflict or says so. */
function refusedByOwner(error: unknown): boolean {
  const status = errorStatus(error);
  return status === 409 || (status === 403 && /organization|enterprise/i.test(errorMessage(error)));
}

async function send(
  octokit: Octokit,
  sendSecret: SecretSender,
  owner: string,
  repo: string,
  group: readonly ActionsChange[],
): Promise<void> {
  const [first] = group;
  if (!first?.payload) throw new Error('no Actions setting to change');
  const { path, variable, secret } = first.payload;

  if (secret !== undefined) {
    await sendSecret(SECRETS_PATH, { owner, repo }, first, secret);
    return;
  }

  if (variable !== undefined) {
    await sendVariable(octokit, VARIABLES_PATH, { owner, repo }, first, variable);
    return;
  }

  let keep = first.payload.keep;
  if (keep === undefined) {
    const { data } = await octokit.request(`GET ${path}`, { owner, repo });
    keep = storedFields(SELECTED_ACTIONS, data as Record<string, unknown>);
  }
  const body: Record<string, unknown> = { ...keep };
  for (const change of group) body[change.payload?.field as string] = change.to;

  if (path === PERMISSIONS.path && body.enabled === false) {
    delete body.allowed_actions;
    delete body.sha_pinning_required;
  }
  if (path === OIDC_SUBJECT.path && body.use_default === true) delete body.include_claim_keys;

  await octokit.request(`PUT ${path}`, { owner, repo, ...body });
}
