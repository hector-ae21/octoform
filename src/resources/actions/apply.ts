/** Sending the Actions configuration of a repository. */

import type { Octokit } from '@octokit/rest';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { describeError } from '../outcomes.js';
import {
  OIDC_SUBJECT,
  PERMISSIONS,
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
}

type ActionsChange = PlannedChange<ActionsPayload>;

/**
 * One request for each endpoint, carrying all its changes, and one for each
 * variable. The changes of a request share its outcome.
 */
export async function applyActions(
  { octokit, owner, repo }: ResourceScopes['repository']['write'],
  changes: readonly ActionsChange[],
): Promise<ChangeOutcome[]> {
  const requests = new Map<string, ActionsChange[]>();
  for (const change of changes) {
    const group = change.payload?.variable === undefined ? change.payload?.path : change.id;
    const list = requests.get(group ?? change.id) ?? [];
    list.push(change);
    requests.set(group ?? change.id, list);
  }

  const outcomes: ChangeOutcome[] = [];
  for (const group of requests.values()) {
    try {
      await send(octokit, owner, repo, group);
      outcomes.push(...group.map(({ id }) => ({ id, outcome: 'applied' as const })));
    } catch (error) {
      const refused = refusedByOwner(error);
      const outcome = refused ? ('blocked' as const) : ('failed' as const);
      const message = refused
        ? `GitHub does not let this repository set it: ${describeError(error)}`
        : describeError(error);
      outcomes.push(...group.map(({ id }) => ({ id, outcome, error: message })));
    }
  }
  return outcomes;
}

/** A setting an organization or enterprise fixes is refused with a conflict or says so. */
function refusedByOwner(error: unknown): boolean {
  const status = errorStatus(error);
  return status === 409 || (status === 403 && /organization|enterprise/i.test(errorMessage(error)));
}

async function send(
  octokit: Octokit,
  owner: string,
  repo: string,
  group: readonly ActionsChange[],
): Promise<void> {
  const [first] = group;
  if (!first?.payload) throw new Error('no Actions setting to change');
  const { path, variable } = first.payload;

  if (variable !== undefined) {
    if (first.operation === 'delete') {
      await octokit.request(`DELETE ${path}`, { owner, repo, name: variable });
    } else if (first.operation === 'create') {
      const create: string = `POST ${VARIABLES_PATH}`;
      await octokit.request(create, {
        owner,
        repo,
        name: variable,
        value: first.to,
      });
    } else {
      await octokit.request(`PATCH ${path}`, { owner, repo, name: variable, value: first.to });
    }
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
