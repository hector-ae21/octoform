/** Sending the Actions configuration of an organization. */

import type { Octokit } from '@octokit/rest';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { storedFields } from '../actions/endpoints.js';
import { ACTIONS_SECRETS, sendOrganizationSecret } from '../organization-secrets.js';
import { describeError } from '../outcomes.js';
import { SecretUnavailable, secretSender } from '../secrets.js';
import type { SecretSender } from '../secrets.js';
import {
  ENDPOINTS,
  OIDC_PROPERTIES_PATH,
  PERMISSIONS,
  RUNNER_GROUPS_PATH,
  RUNNER_GROUP_PATH,
  GROUP_REPOSITORIES_PATH,
  SELECTED_ACTIONS,
  VARIABLES_PATH,
  VARIABLE_REPOSITORIES_PATH,
} from './endpoints.js';
import type {
  BlockedCode,
  ChangeOutcome,
  OrganizationSecretPayload,
  PlannedChange,
  ResourceScopes,
} from '../../types/index.js';

/** Where a change to an organization's Actions configuration is written. */
export type OrganizationActionsPayload =
  | {
      kind: 'endpoint';
      endpoint: string;
      field: string;
      /**
       * The fields the endpoint held, sent back with the change. Absent when
       * they can be read only once the changes before this one are made.
       */
      keep?: Record<string, unknown>;
    }
  | { kind: 'repositories'; path: string; ids: number[] }
  | { kind: 'property'; name: string }
  /** Without an id the group is created from `body`; without a body it is deleted. */
  | { kind: 'group'; id?: number; body?: Record<string, unknown> }
  | { kind: 'groupRepositories'; id: number; ids: number[] }
  | { kind: 'variable'; name: string; body?: Record<string, unknown> }
  | { kind: 'variableRepositories'; name: string; ids: number[] }
  | OrganizationSecretPayload;

type ActionsChange = PlannedChange<OrganizationActionsPayload>;

/** One request for each endpoint, carrying all its changes, and one for each other change. */
export async function applyOrganizationActions(
  { octokit, owner }: ResourceScopes['organization']['write'],
  changes: readonly ActionsChange[],
): Promise<ChangeOutcome[]> {
  const requests = new Map<string, ActionsChange[]>();
  for (const change of changes) {
    const group =
      change.payload?.kind === 'endpoint' ? `endpoint:${change.payload.endpoint}` : change.id;
    const list = requests.get(group) ?? [];
    list.push(change);
    requests.set(group, list);
  }

  const sendSecret = secretSender(octokit);
  const outcomes: ChangeOutcome[] = [];
  for (const group of requests.values()) {
    try {
      await send(octokit, sendSecret, owner, group);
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
        error: `GitHub does not let this organization set it: ${describeError(error)}`,
        blockedCode: refusalCode(error),
      }
    : { outcome: 'failed' as const, error: describeError(error) };
}

/** A setting an enterprise fixes, or a plan does not include, is refused and says so. */
function refusedByOwner(error: unknown): boolean {
  const status = errorStatus(error);
  return (
    status === 409 || (status === 403 && /enterprise|plan\b|upgrade/i.test(errorMessage(error)))
  );
}

/** Whether a refusal is about what the plan includes rather than a fixed setting. */
function refusalCode(error: unknown): BlockedCode {
  return /plan\b|upgrade/i.test(errorMessage(error)) ? 'unsupported.plan' : 'unsupported.enforced';
}

async function send(
  octokit: Octokit,
  sendSecret: SecretSender,
  org: string,
  group: readonly ActionsChange[],
): Promise<void> {
  const [first] = group;
  const payload = first?.payload;
  if (!first || !payload) throw new Error('no Actions setting to change');
  /** The routes are held in variables so their typing does not fix the body's shape here. */
  const request = (route: string, parameters: Record<string, unknown> = {}): Promise<unknown> =>
    octokit.request(route, { org, ...parameters });

  switch (payload.kind) {
    case 'endpoint':
      await sendEndpoint(octokit, org, payload.endpoint, group);
      return;
    case 'repositories':
      await request(`PUT ${payload.path}`, { selected_repository_ids: payload.ids });
      return;
    case 'property':
      if (first.operation === 'delete') {
        await request(`DELETE ${OIDC_PROPERTIES_PATH}/{custom_property_name}`, {
          custom_property_name: payload.name,
        });
      } else {
        await request(`POST ${OIDC_PROPERTIES_PATH}`, { custom_property_name: payload.name });
      }
      return;
    case 'group':
      if (payload.id === undefined) {
        await request(`POST ${RUNNER_GROUPS_PATH}`, payload.body);
      } else if (first.operation === 'delete') {
        await request(`DELETE ${RUNNER_GROUP_PATH}`, { runner_group_id: payload.id });
      } else {
        await request(`PATCH ${RUNNER_GROUP_PATH}`, {
          runner_group_id: payload.id,
          ...payload.body,
        });
      }
      return;
    case 'groupRepositories':
      await request(`PUT ${GROUP_REPOSITORIES_PATH}`, {
        runner_group_id: payload.id,
        selected_repository_ids: payload.ids,
      });
      return;
    case 'variable':
      if (first.operation === 'create') {
        await request(`POST ${VARIABLES_PATH}`, { name: payload.name, ...payload.body });
      } else if (first.operation === 'delete') {
        await request(`DELETE ${VARIABLES_PATH}/{name}`, { name: payload.name });
      } else {
        await request(`PATCH ${VARIABLES_PATH}/{name}`, { name: payload.name, ...payload.body });
      }
      return;
    case 'variableRepositories':
      await request(`PUT ${VARIABLE_REPOSITORIES_PATH}`, {
        name: payload.name,
        selected_repository_ids: payload.ids,
      });
      return;
    case 'secret':
    case 'secretRepositories':
      await sendOrganizationSecret(octokit, sendSecret, org, ACTIONS_SECRETS, first, payload);
  }
}

async function sendEndpoint(
  octokit: Octokit,
  org: string,
  part: string,
  group: readonly ActionsChange[],
): Promise<void> {
  const endpoint = ENDPOINTS.find((candidate) => candidate.part === part);
  if (!endpoint) throw new Error(`no Actions endpoint "${part}"`);
  const fields = group.flatMap((change) =>
    change.payload?.kind === 'endpoint' ? [[change.payload, change.to] as const] : [],
  );

  let keep = fields[0]?.[0].keep;
  if (keep === undefined) {
    const read: string = `GET ${endpoint.path}`;
    const { data } = await octokit.request(read, { org });
    keep = storedFields(SELECTED_ACTIONS, data as Record<string, unknown>);
  }
  const body: Record<string, unknown> = { ...keep };
  for (const [payload, to] of fields) body[payload.field] = to;

  if (endpoint === PERMISSIONS && body.enabled_repositories === 'none') {
    delete body.allowed_actions;
    delete body.sha_pinning_required;
  }
  const write: string = `PUT ${endpoint.path}`;
  await octokit.request(write, { org, ...body });
}
