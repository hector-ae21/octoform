/** Which changes close the difference between the declared and the stored configuration. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { findName, includesName, nameKey, sameName } from '../../core/names.js';
import { external } from '../../report/format.js';
import { declaredAt, storedFields } from '../actions/endpoints.js';
import { allOf, blockedBy } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { ENDPOINTS, PERMISSIONS, RETENTION, SELECTED_ACTIONS, SELECTIONS } from './endpoints.js';
import type { OrganizationActionsPayload } from './apply.js';
import type { OrganizationEndpoint } from './endpoints.js';
import type { Draft } from '../drafts.js';
import type {
  Blocked,
  BlockedCode,
  ExistingOrganizationVariable,
  ExistingRepositoryRef,
  ExistingRunnerGroup,
  OrganizationActionsPolicy,
  OrganizationState,
  OrganizationVariableSetting,
  RunnerGroupPolicy,
} from '../../types/index.js';

type Held = OrganizationState;

const KEY = 'organization.actions.';

/** Settings that mean nothing while Actions is off for every repository. */
const NEEDS_ACTIONS = /^(allowed_actions$|sha_pinning_required$|selected_actions\.)/;

/** Compared without regard to order. */
const UNORDERED: ReadonlySet<string> = new Set(['patterns_allowed']);

export function planOrganizationActions(
  declared: OrganizationActionsPolicy,
  observed: OrganizationState,
  properties: readonly string[],
): ReturnType<typeof drafted<OrganizationActionsPayload>> {
  return drafted<OrganizationActionsPayload>((draft) => {
    for (const endpoint of ENDPOINTS) planEndpoint(endpoint, declared, observed, draft);
    planSelections(declared, observed, draft);
    planOidcProperties(declared, observed, properties, draft);
    planRunnerGroups(declared, observed, draft);
    planVariables(declared, observed, draft);
  });
}

function planEndpoint(
  endpoint: OrganizationEndpoint,
  declared: OrganizationActionsPolicy,
  observed: Held,
  draft: Draft,
): void {
  const permissions = observed.actionsEndpoints?.[PERMISSIONS.part];

  for (const [path, field] of Object.entries(endpoint.fields)) {
    const wanted = declaredAt(declared, path);
    if (wanted === undefined) continue;
    const key = `${KEY}${path}`;
    const risk = endpoint === RETENTION ? 'normal' : 'sensitive';
    const block = (from: unknown, code: BlockedCode, reason: string): void =>
      draft(key, from, wanted, { ...blockedBy(code, reason), risk, operation: 'update' });

    let unselected = false;
    if (NEEDS_ACTIONS.test(path)) {
      if (declared.enabled_repositories === 'none') continue;
      if (!permissions) {
        block(UNREADABLE, 'read.incomplete', 'could not read the Actions permissions');
        continue;
      }
      if (
        permissions.enabled_repositories === 'none' &&
        !isManaged(declared.enabled_repositories)
      ) {
        block(
          null,
          'declaration.missing',
          'Actions is disabled for every repository; declare actions.enabled_repositories',
        );
        continue;
      }
      unselected = endpoint === SELECTED_ACTIONS && permissions.allowed_actions !== 'selected';
    }

    const held = unselected ? {} : observed.actionsEndpoints?.[endpoint.part];
    if (!held) {
      block(UNREADABLE, 'read.incomplete', 'could not read the current value');
      continue;
    }
    const current = held[field] ?? null;
    if (same(current, wanted, UNORDERED.has(field))) continue;

    if (endpoint === RETENTION && Number(wanted) > Number(held.maximum_allowed_days)) {
      block(
        current,
        'unsupported.value',
        `this organization allows at most ${String(held.maximum_allowed_days)} days`,
      );
      continue;
    }
    draft<OrganizationActionsPayload>(key, current, wanted, {
      risk,
      operation: current === null ? 'create' : 'update',
      payload: {
        kind: 'endpoint',
        endpoint: endpoint.part,
        field,
        ...(unselected ? {} : { keep: storedFields(endpoint, held) }),
      },
    });
  }
}

/** The ids of the declared repositories, or why they cannot be told. */
function resolved(
  names: readonly string[],
  observed: Held,
): { ids: number[] } | { refused: Blocked } {
  const ids: number[] = [];
  const problems: Blocked[] = [];
  for (const name of names) {
    const found = observed.actionsRepositoryIds?.[nameKey(name)];
    if (!found) {
      problems.push(blockedBy('read.incomplete', `could not read repository "${external(name)}"`));
    } else if ('problem' in found) {
      problems.push(blockedBy(found.code ?? 'reference.not-found', found.problem));
    } else ids.push(found.id);
  }
  const refused = allOf(problems);
  return refused ? { refused } : { ids };
}

const namesOf = (repositories: readonly ExistingRepositoryRef[]): string[] =>
  repositories.map((repository) => repository.name);

/**
 * One change for a complete list of repositories.
 *
 * @param stored - What is selected, `UNREADABLE`, or `null` when GitHub holds no
 *   selection to read yet.
 */
function planRepositories(
  key: string,
  names: readonly string[],
  stored: readonly ExistingRepositoryRef[] | null | typeof UNREADABLE,
  observed: Held,
  payload: (ids: number[]) => OrganizationActionsPayload,
  draft: Draft,
  extra: { refused?: Blocked; waitsFor?: string[] } = {},
): void {
  const risk = 'sensitive' as const;
  const shown = [...names];
  if (extra.refused !== undefined || stored === UNREADABLE) {
    draft(key, UNREADABLE, shown, {
      risk,
      operation: 'update',
      ...(extra.refused ??
        blockedBy('read.incomplete', 'could not read the selected repositories')),
    });
    return;
  }
  const found = resolved(names, observed);
  if ('refused' in found) {
    draft(key, stored ? namesOf(stored) : null, shown, {
      risk,
      operation: 'update',
      ...found.refused,
    });
    return;
  }
  if (
    stored &&
    sameIds(
      stored.map(({ id }) => id),
      found.ids,
    )
  )
    return;
  draft<OrganizationActionsPayload>(key, stored ? namesOf(stored) : null, shown, {
    risk,
    operation: 'update',
    payload: payload(found.ids),
    ...(extra.waitsFor ? { waitsFor: extra.waitsFor } : {}),
  });
}

function sameIds(first: readonly number[], second: readonly number[]): boolean {
  const form = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join();
  return form(first) === form(second);
}

function planSelections(declared: OrganizationActionsPolicy, observed: Held, draft: Draft): void {
  for (const selection of SELECTIONS) {
    const names = declaredAt(declared, selection.path) as string[] | undefined;
    if (!names) continue;
    const endpoint = observed.actionsEndpoints?.[selection.endpoint];
    const stored = !endpoint
      ? UNREADABLE
      : endpoint.enabled_repositories === 'selected'
        ? (observed.actionsRepositories?.[selection.path] ?? UNREADABLE)
        : null;
    planRepositories(
      `${KEY}${selection.path}`,
      names,
      stored,
      observed,
      (ids) => ({ kind: 'repositories', path: selection.route, ids }),
      draft,
    );
  }
}

/** The properties are complete; one an enterprise added cannot be removed and is left. */
function planOidcProperties(
  declared: OrganizationActionsPolicy,
  observed: Held,
  declaredProperties: readonly string[],
  draft: Draft,
): void {
  const wanted = declared.oidc_subject?.properties;
  if (!wanted) return;
  const held = observed.actionsOidcProperties;
  const keyOf = (name: string): string => `${KEY}oidc_subject.properties.${name}`;
  if (!held) {
    for (const name of wanted) {
      draft(keyOf(name), UNREADABLE, name, {
        risk: 'sensitive',
        ...blockedBy('read.incomplete', 'could not read the custom properties in the token'),
      });
    }
    return;
  }
  for (const name of wanted) {
    if (held.some((property) => sameName(property.name, name))) continue;
    const defining = findName(declaredProperties, name);
    draft<OrganizationActionsPayload>(keyOf(name), null, name, {
      risk: 'sensitive',
      payload: { kind: 'property', name },
      ...(defining ? { waitsFor: [`organization.properties.${defining}`] } : {}),
    });
  }
  for (const property of held) {
    if (property.inherited || includesName(wanted, property.name)) continue;
    draft<OrganizationActionsPayload>(keyOf(property.name), property.name, null, {
      operation: 'delete',
      risk: 'sensitive',
      payload: { kind: 'property', name: property.name },
    });
  }
}

/** The settings of a runner group, as one line each. */
function describeGroup(settings: Record<string, unknown>): string {
  const parts = Object.entries(settings).map(([name, value]) => {
    const shown = Array.isArray(value) ? value.join(', ') || 'none' : String(value);
    return `${name}: ${shown}`;
  });
  return parts.join('; ') || 'present';
}

/** The body fields a policy writes on a runner group, without its repositories. */
function writtenFields(wanted: RunnerGroupPolicy): Record<string, unknown> {
  return {
    ...(isManaged(wanted.visibility) ? { visibility: wanted.visibility } : {}),
    ...(typeof wanted.allows_public_repositories === 'boolean'
      ? { allows_public_repositories: wanted.allows_public_repositories }
      : {}),
  };
}

function planRunnerGroups(declared: OrganizationActionsPolicy, observed: Held, draft: Draft): void {
  for (const [name, wanted] of Object.entries(declared.runner_groups ?? {})) {
    if (!isManaged(wanted)) continue;
    const key = `${KEY}runner_groups.${name}`;
    const groups = observed.actionsRunnerGroups;
    if (!groups) {
      draft(
        key,
        UNREADABLE,
        wanted.mode === 'absent' ? null : describeGroup(writtenFields(wanted)),
        {
          risk: 'sensitive',
          operation: 'update',
          ...blockedBy('read.incomplete', 'could not read the runner groups'),
        },
      );
      continue;
    }
    const current = groups.find((group) => sameName(group.name, name));
    if (wanted.mode === 'absent') {
      if (current) planGroupRemoval(key, current, draft);
    } else if (current) {
      planGroupUpdate(key, wanted, current, observed, draft);
    } else {
      planGroupCreation(key, name, wanted, observed, draft);
    }
  }
}

function planGroupRemoval(key: string, current: ExistingRunnerGroup, draft: Draft): void {
  const refused = current.default
    ? blockedBy('conflict.state', 'the default runner group cannot be removed')
    : current.inherited
      ? blockedBy(
          'unsupported.enforced',
          'a runner group inherited from an enterprise cannot be removed',
        )
      : undefined;
  draft<OrganizationActionsPayload>(key, current.name, null, {
    operation: 'delete',
    risk: 'destructive',
    ...(refused ?? { payload: { kind: 'group', id: current.id } }),
  });
}

function planGroupCreation(
  key: string,
  name: string,
  wanted: RunnerGroupPolicy,
  observed: Held,
  draft: Draft,
): void {
  const repositories = wanted.repositories ?? undefined;
  const workflows = wanted.workflows ?? undefined;
  const fields = writtenFields(wanted);
  const shown = describeGroup({
    ...fields,
    ...(repositories ? { repositories } : {}),
    ...(workflows ? { workflows } : {}),
  });
  const found = repositories ? resolved(repositories, observed) : undefined;
  const refused =
    repositories && wanted.visibility !== 'selected'
      ? blockedBy(
          'declaration.missing',
          'declare visibility: selected for a new group to take a list of repositories',
        )
      : found && 'refused' in found
        ? found.refused
        : undefined;
  draft<OrganizationActionsPayload>(key, null, shown, {
    risk: 'sensitive',
    ...(refused ?? {
      payload: {
        kind: 'group',
        body: {
          name,
          ...fields,
          ...(found && 'ids' in found ? { selected_repository_ids: found.ids } : {}),
          ...(workflows?.length
            ? { restricted_to_workflows: true, selected_workflows: workflows }
            : {}),
        },
      },
    }),
  });
}

function planGroupUpdate(
  key: string,
  wanted: RunnerGroupPolicy,
  current: ExistingRunnerGroup,
  observed: Held,
  draft: Draft,
): void {
  const fields = writtenFields(wanted);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(fields)) {
    const held = current[field as 'visibility' | 'allows_public_repositories'];
    if (held === value) continue;
    before[field] = held;
    after[field] = value;
  }

  const workflows = wanted.workflows ?? undefined;
  const restricted = current.restricted_to_workflows ? current.selected_workflows : [];
  const rewrites = workflows !== undefined && !same(restricted, workflows, true);
  if (rewrites && current.workflow_restrictions_read_only) {
    draft(`${key}.workflows`, restricted, workflows, {
      risk: 'sensitive',
      operation: 'update',
      ...blockedBy(
        'unsupported.enforced',
        'the workflow restriction of this runner group is read-only',
      ),
    });
  } else if (rewrites) {
    before.workflows = restricted;
    after.workflows = workflows;
  }

  const changed = Object.keys(after).length > 0;
  if (changed) {
    const lifted = 'workflows' in after && workflows?.length === 0;
    const keep: Record<string, unknown> = {
      name: current.name,
      visibility: current.visibility,
      allows_public_repositories: current.allows_public_repositories,
      ...(current.workflow_restrictions_read_only
        ? {}
        : {
            restricted_to_workflows: current.restricted_to_workflows,
            selected_workflows: current.selected_workflows,
          }),
      ...(current.network_configuration_id
        ? { network_configuration_id: current.network_configuration_id }
        : {}),
    };
    draft<OrganizationActionsPayload>(key, describeGroup(before), describeGroup(after), {
      risk: lifted ? 'destructive' : 'sensitive',
      operation: 'update',
      payload: {
        kind: 'group',
        id: current.id,
        body: {
          ...keep,
          ...fields,
          ...('workflows' in after
            ? {
                restricted_to_workflows: (workflows?.length ?? 0) > 0,
                selected_workflows: workflows,
              }
            : {}),
        },
      },
    });
  }

  const repositories = wanted.repositories ?? undefined;
  if (!repositories) return;
  const visibility = wanted.visibility ?? current.visibility;
  planRepositories(
    `${key}.repositories`,
    repositories,
    current.visibility === 'selected' ? (current.repositories ?? UNREADABLE) : null,
    observed,
    (ids) => ({ kind: 'groupRepositories', id: current.id, ids }),
    draft,
    visibility === 'selected'
      ? changed
        ? { waitsFor: [key] }
        : {}
      : {
          refused: blockedBy(
            'declaration.missing',
            'declare visibility: selected for the group to take a list of repositories',
          ),
        },
  );
}

function planVariables(declared: OrganizationActionsPolicy, observed: Held, draft: Draft): void {
  for (const [name, declaration] of Object.entries(declared.variables ?? {})) {
    if (!isManaged(declaration)) continue;
    const wanted: OrganizationVariableSetting =
      typeof declaration === 'string' ? { value: declaration } : declaration;
    const key = `${KEY}variables.${name}`;
    const variables = observed.actionsVariables;
    if (!variables) {
      draft(key, UNREADABLE, wanted.mode === 'absent' ? null : (wanted.value ?? 'present'), {
        operation: 'update',
        ...blockedBy('read.incomplete', 'could not read the existing variables'),
      });
      continue;
    }
    const current = variables.find((held) => sameName(held.name, name));
    if (wanted.mode === 'absent') {
      if (!current) continue;
      draft<OrganizationActionsPayload>(key, current.value, null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { kind: 'variable', name: current.name },
      });
    } else if (current) {
      planVariableUpdate(key, wanted, current, observed, draft);
    } else {
      planVariableCreation(key, name, wanted, observed, draft);
    }
  }
}

const describeVariable = (value: string | undefined, visibility?: string): string =>
  visibility === undefined ? (value ?? 'present') : `${value} (visibility: ${visibility})`;

function planVariableCreation(
  key: string,
  name: string,
  wanted: OrganizationVariableSetting,
  observed: Held,
  draft: Draft,
): void {
  const { value, visibility, repositories } = wanted;
  const found = repositories ? resolved(repositories, observed) : undefined;
  const shown = describeVariable(value, visibility);
  const refused =
    value === undefined
      ? blockedBy('declaration.missing', 'declare a value: GitHub needs one for a new variable')
      : visibility === undefined
        ? blockedBy(
            'declaration.missing',
            'declare visibility: GitHub needs one for a new variable',
          )
        : found && 'refused' in found
          ? found.refused
          : undefined;
  draft<OrganizationActionsPayload>(
    key,
    null,
    repositories ? `${shown}; repositories: ${repositories.join(', ') || 'none'}` : shown,
    {
      risk: 'sensitive',
      ...(refused ?? {
        payload: {
          kind: 'variable',
          name,
          body: {
            value,
            visibility,
            ...(found && 'ids' in found ? { selected_repository_ids: found.ids } : {}),
          },
        },
      }),
    },
  );
}

function planVariableUpdate(
  key: string,
  wanted: OrganizationVariableSetting,
  current: ExistingOrganizationVariable,
  observed: Held,
  draft: Draft,
): void {
  const { value, visibility, repositories } = wanted;
  const newValue = value !== undefined && value !== current.value;
  const newVisibility = visibility !== undefined && visibility !== current.visibility;

  if (newValue || newVisibility) {
    /** A variable that starts selecting repositories is sent them in the same request. */
    const found =
      newVisibility && visibility === 'selected'
        ? resolved(repositories ?? [], observed)
        : undefined;
    draft<OrganizationActionsPayload>(
      key,
      newVisibility ? describeVariable(current.value, current.visibility) : current.value,
      newVisibility
        ? [
            describeVariable(value ?? current.value, visibility),
            ...(found ? [`repositories: ${repositories?.join(', ') || 'none'}`] : []),
          ].join('; ')
        : value,
      {
        risk: newVisibility ? 'sensitive' : 'normal',
        operation: 'update',
        ...(found && 'refused' in found
          ? found.refused
          : {
              payload: {
                kind: 'variable',
                name: current.name,
                body: {
                  ...(newValue ? { value } : {}),
                  ...(newVisibility ? { visibility } : {}),
                  ...(found ? { selected_repository_ids: found.ids } : {}),
                },
              },
            }),
      },
    );
  }

  if (!repositories || (newVisibility && visibility === 'selected')) return;
  planRepositories(
    `${key}.repositories`,
    repositories,
    current.visibility === 'selected' ? (current.repositories ?? UNREADABLE) : null,
    observed,
    (ids) => ({ kind: 'variableRepositories', name: current.name, ids }),
    draft,
    (visibility ?? current.visibility) === 'selected'
      ? {}
      : {
          refused: blockedBy(
            'declaration.missing',
            'declare visibility: selected for the variable to take a list of repositories',
          ),
        },
  );
}

function same(current: unknown, wanted: unknown, unordered: boolean): boolean {
  if (!Array.isArray(current) || !Array.isArray(wanted)) return current === wanted;
  const form = (list: unknown[]): string =>
    JSON.stringify(unordered ? list.map(String).sort() : list.map(String));
  return form(current) === form(wanted);
}
