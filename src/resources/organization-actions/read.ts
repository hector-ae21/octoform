/** What GitHub holds of an organization's Actions configuration. */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../../config/sentinels.js';
import { findName, includesName, movedTo, nameKey, sameName } from '../../core/names.js';
import { external } from '../../report/format.js';
import { errorStatus } from '../../transports/errors.js';
import { paginateAll } from '../../transports/rest.js';
import { declaredAt, declaresAny } from '../actions/endpoints.js';
import { readFailure } from '../diagnostics.js';
import { readVariables } from '../variables.js';
import {
  ENDPOINTS,
  GROUP_REPOSITORIES_PATH,
  OIDC_PROPERTIES_PATH,
  PERMISSIONS,
  RUNNER_GROUPS_PATH,
  SELECTED_ACTIONS,
  SELECTIONS,
  VARIABLES_PATH,
  VARIABLE_REPOSITORIES_PATH,
} from './endpoints.js';
import type { OrganizationEndpoint } from './endpoints.js';
import type {
  ExistingOidcProperty,
  ExistingOrganizationVariable,
  ExistingRepositoryRef,
  ExistingRunnerGroup,
  NameLookup,
  OnReadError,
  OrganizationActionsPolicy,
  OrganizationState,
} from '../../types/index.js';

type Failed = (claim: string, error: unknown) => void;

const KEY = 'organization.actions.';

/** Read what the policy declares. A member that could not be read is left out. */
export async function readOrganizationActions(
  octokit: Octokit,
  org: string,
  declared: OrganizationActionsPolicy,
  failed?: Failed,
): Promise<OrganizationState> {
  const state: OrganizationState = {};
  const endpoints = await readEndpoints(octokit, org, declared, failed);
  if (Object.keys(endpoints).length > 0) state.actionsEndpoints = endpoints;

  const repositories: Record<string, ExistingRepositoryRef[]> = {};
  for (const selection of SELECTIONS) {
    if (!declaredAt(declared, selection.path)) continue;
    if (endpoints[selection.endpoint]?.enabled_repositories !== 'selected') continue;
    const list = await readRepositories(octokit, selection.route, { org }, (error) =>
      failed?.(`${KEY}${selection.path}`, error),
    );
    if (list !== UNREADABLE) repositories[selection.path] = list;
  }
  if (Object.keys(repositories).length > 0) state.actionsRepositories = repositories;

  if (declared.oidc_subject?.properties) {
    const properties = await readOidcProperties(octokit, org, (error) =>
      failed?.(`${KEY}oidc_subject.properties.`, error),
    );
    if (properties !== UNREADABLE) state.actionsOidcProperties = properties;
  }
  if (Object.values(declared.runner_groups ?? {}).some(Boolean)) {
    const groups = await readRunnerGroups(octokit, org, declared, failed);
    if (groups !== UNREADABLE) state.actionsRunnerGroups = groups;
  }
  if (Object.values(declared.variables ?? {}).some((entry) => entry !== null)) {
    const variables = await readOrganizationVariables(octokit, org, declared, failed);
    if (variables !== UNREADABLE) state.actionsVariables = variables;
  }

  const ids = await lookUpRepositories(octokit, org, declared, state);
  if (ids) state.actionsRepositoryIds = ids;
  return state;
}

async function readEndpoints(
  octokit: Octokit,
  org: string,
  declared: OrganizationActionsPolicy,
  failed: Failed | undefined,
): Promise<Record<string, Record<string, unknown>>> {
  const held: Record<string, Record<string, unknown>> = {};
  const read = async (endpoint: OrganizationEndpoint): Promise<void> => {
    try {
      const route: string = `GET ${endpoint.path}`;
      const { data } = await octokit.request(route, { org });
      const answer = data as Record<string, unknown>;
      if (endpoint.answers.every((field) => answer[field] !== undefined)) {
        held[endpoint.part] = answer;
      }
    } catch (error) {
      for (const path of pathsNeeding(endpoint)) failed?.(`${KEY}${path}`, error);
    }
  };

  const needsPermissions =
    declaresAny(declared, PERMISSIONS) ||
    declaresAny(declared, SELECTED_ACTIONS) ||
    Boolean(declared.repositories);
  await Promise.all(
    ENDPOINTS.filter(
      (endpoint) =>
        endpoint !== SELECTED_ACTIONS &&
        (declaresAny(declared, endpoint) ||
          (endpoint === PERMISSIONS && needsPermissions) ||
          SELECTIONS.some(
            (selection) =>
              selection.endpoint === endpoint.part && declaredAt(declared, selection.path),
          )),
    ).map(read),
  );
  /** GitHub answers for a selection of actions only once it is in use. */
  if (
    declaresAny(declared, SELECTED_ACTIONS) &&
    held[PERMISSIONS.part]?.allowed_actions === 'selected'
  ) {
    await read(SELECTED_ACTIONS);
  }
  return held;
}

/** The policy paths that cannot be planned without the answer of an endpoint. */
function pathsNeeding(endpoint: OrganizationEndpoint): string[] {
  /** Selected actions are only read once the permissions are. */
  const endpoints = endpoint === PERMISSIONS ? [endpoint, SELECTED_ACTIONS] : [endpoint];
  return [
    ...endpoints.flatMap(({ fields }) => Object.keys(fields)),
    ...SELECTIONS.filter((selection) => selection.endpoint === endpoint.part).map(
      (selection) => selection.path,
    ),
  ];
}

async function readRepositories(
  octokit: Octokit,
  path: string,
  params: Record<string, string | number>,
  onError: OnReadError,
): Promise<ExistingRepositoryRef[] | typeof UNREADABLE> {
  try {
    const list = (await paginateAll(octokit, `GET ${path}`, params)) as ExistingRepositoryRef[];
    return list.map(({ id, name }) => ({ id, name }));
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

async function readOidcProperties(
  octokit: Octokit,
  org: string,
  onError: OnReadError,
): Promise<ExistingOidcProperty[] | typeof UNREADABLE> {
  try {
    const route: string = `GET ${OIDC_PROPERTIES_PATH}`;
    const { data } = await octokit.request(route, { org });
    return (data as Array<{ custom_property_name: string; inclusion_source?: string }>).map(
      (entry) => ({
        name: entry.custom_property_name,
        inherited: entry.inclusion_source === 'enterprise',
      }),
    );
  } catch (error) {
    onError(error);
    return UNREADABLE;
  }
}

async function readRunnerGroups(
  octokit: Octokit,
  org: string,
  declared: OrganizationActionsPolicy,
  failed: Failed | undefined,
): Promise<ExistingRunnerGroup[] | typeof UNREADABLE> {
  let listed: Array<Partial<ExistingRunnerGroup> & { id: number; name: string }>;
  try {
    listed = (await paginateAll(octokit, `GET ${RUNNER_GROUPS_PATH}`, {
      org,
    })) as typeof listed;
  } catch (error) {
    failed?.(`${KEY}runner_groups.`, error);
    return UNREADABLE;
  }
  const groups: ExistingRunnerGroup[] = [];
  for (const raw of listed) {
    const group: ExistingRunnerGroup = {
      id: raw.id,
      name: raw.name,
      visibility: raw.visibility ?? '',
      default: raw.default ?? false,
      inherited: raw.inherited ?? false,
      allows_public_repositories: raw.allows_public_repositories ?? false,
      restricted_to_workflows: raw.restricted_to_workflows ?? false,
      selected_workflows: raw.selected_workflows ?? [],
      workflow_restrictions_read_only: raw.workflow_restrictions_read_only ?? false,
      ...(raw.network_configuration_id
        ? { network_configuration_id: raw.network_configuration_id }
        : {}),
    };
    const name = findName(Object.keys(declared.runner_groups ?? {}), group.name);
    if (name && declared.runner_groups?.[name]?.repositories && group.visibility === 'selected') {
      group.repositories = await readRepositories(
        octokit,
        GROUP_REPOSITORIES_PATH,
        { org, runner_group_id: group.id },
        (error) => failed?.(`${KEY}runner_groups.${name}.repositories`, error),
      );
    }
    groups.push(group);
  }
  return groups;
}

async function readOrganizationVariables(
  octokit: Octokit,
  org: string,
  declared: OrganizationActionsPolicy,
  failed: Failed | undefined,
): Promise<ExistingOrganizationVariable[] | typeof UNREADABLE> {
  const listed = await readVariables(octokit, VARIABLES_PATH, { org }, (error) =>
    failed?.(`${KEY}variables.`, error),
  );
  if (listed === UNREADABLE) return UNREADABLE;
  const variables = listed as ExistingOrganizationVariable[];
  for (const variable of variables) {
    const name = findName(Object.keys(declared.variables ?? {}), variable.name);
    const wanted = name ? declared.variables?.[name] : undefined;
    if (typeof wanted !== 'object' || !wanted?.repositories) continue;
    if (variable.visibility !== 'selected') continue;
    variable.repositories = await readRepositories(
      octokit,
      VARIABLE_REPOSITORIES_PATH,
      { org, name: variable.name },
      (error) => failed?.(`${KEY}variables.${name}.repositories`, error),
    );
  }
  return variables;
}

/** Every repository name the policy lists. */
function declaredRepositories(declared: OrganizationActionsPolicy): string[] {
  return [
    ...(declared.repositories ?? []),
    ...(declared.self_hosted_runners?.repositories ?? []),
    ...Object.values(declared.runner_groups ?? {}).flatMap((group) => group?.repositories ?? []),
    ...Object.values(declared.variables ?? {}).flatMap((variable) =>
      typeof variable === 'object' ? (variable?.repositories ?? []) : [],
    ),
  ];
}

/** Look up the declared names no selection that was read already holds. */
async function lookUpRepositories(
  octokit: Octokit,
  org: string,
  declared: OrganizationActionsPolicy,
  state: OrganizationState,
): Promise<Record<string, NameLookup> | undefined> {
  const stored = [
    ...Object.values(state.actionsRepositories ?? {}),
    ...[...(state.actionsRunnerGroups ?? []), ...(state.actionsVariables ?? [])].map(
      ({ repositories }) => (Array.isArray(repositories) ? repositories : []),
    ),
  ].flat();
  const found: Record<string, NameLookup> = {};
  const unknown: string[] = [];
  for (const name of declaredRepositories(declared)) {
    const held = stored.find((repository) => sameName(repository.name, name));
    if (held) found[nameKey(name)] = { id: held.id };
    else if (!includesName(unknown, name)) unknown.push(name);
  }
  await Promise.all(
    unknown.map(async (name) => {
      try {
        const { data } = await octokit.request('GET /repos/{owner}/{repo}', {
          owner: org,
          repo: name,
        });
        const now = movedTo(data, org, name);
        found[nameKey(name)] =
          now === undefined
            ? { id: (data as { id: number }).id }
            : {
                problem: `"${external(name)}" is now "${external(now)}"`,
                code: 'reference.not-found',
              };
      } catch (error) {
        if (errorStatus(error) === 404) {
          found[nameKey(name)] = {
            problem: `there is no repository "${external(name)}" in ${external(org)}`,
            code: 'reference.not-found',
          };
          return;
        }
        const { code, reason } = readFailure(error);
        found[nameKey(name)] = {
          problem: `could not read repository "${external(name)}": ${reason}`,
          code,
        };
      }
    }),
  );
  return Object.keys(found).length > 0 ? found : undefined;
}
