/** Which changes close the difference between the declared and the stored configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { sameName } from '../../core/names.js';
import { drafted } from '../drafts.js';
import {
  ARTIFACT_RETENTION,
  ENDPOINTS,
  OIDC_SUBJECT,
  PERMISSIONS,
  SELECTED_ACTIONS,
  VARIABLE_PATH,
  declaredAt,
  storedFields,
} from './endpoints.js';
import type { ActionsPayload } from './apply.js';
import type { ActionsEndpoint } from './endpoints.js';
import type { Draft } from '../drafts.js';
import type {
  ActionsPolicy,
  ChangeProposal,
  ExistingActionsPermissions,
  ExistingVariable,
  RepoDetail,
  VariableSetting,
} from '../../types/index.js';

/** What was read, by the member of the observed state that holds it. */
export type ActionsState = Readonly<Record<string, unknown>>;

/** Fields compared without regard to order. */
const UNORDERED: ReadonlySet<string> = new Set(['patterns_allowed']);

/** Settings whose change widens nothing and exposes nothing. */
const ROUTINE: ReadonlySet<string> = new Set([
  'retention_days',
  'cache.retention_days',
  'cache.size_gb',
]);

export function planActions(
  declared: ActionsPolicy,
  observed: ActionsState,
  visibility: RepoDetail['visibility'],
): Array<ChangeProposal<ActionsPayload>> {
  return drafted<ActionsPayload>((draft) => {
    for (const endpoint of ENDPOINTS) planEndpoint(endpoint, declared, observed, visibility, draft);
    planVariables(declared, observed.actionsVariables, draft);
  });
}

function planEndpoint(
  endpoint: ActionsEndpoint,
  declared: ActionsPolicy,
  observed: ActionsState,
  visibility: RepoDetail['visibility'],
  draft: Draft,
): void {
  const permissions = observed[PERMISSIONS.part] as
    ExistingActionsPermissions | typeof UNREADABLE | undefined;

  for (const [path, field] of Object.entries(endpoint.fields)) {
    const wanted = declaredAt(declared, path);
    if (wanted === undefined) continue;
    const key = `actions.${path}`;
    const risk = ROUTINE.has(path) ? 'normal' : 'sensitive';
    const block = (from: unknown, blocked: string): void =>
      draft(key, from, wanted, { blocked, risk, operation: 'update' });

    if (endpoint.privateOnly && visibility === 'public') {
      block(null, 'GitHub offers this to private and internal repositories only');
      continue;
    }

    /** Whether GitHub has no selection to read until it is told to take one. */
    let unselected = false;
    const inPermissions = endpoint === PERMISSIONS || endpoint === SELECTED_ACTIONS;
    if (inPermissions && path !== 'enabled') {
      if (declared.enabled === false) continue;
      if (endpoint === SELECTED_ACTIONS && declared.allowed_actions !== 'selected') {
        block(null, 'declare actions.allowed_actions: selected for this to apply');
        continue;
      }
      if (permissions === undefined || permissions === UNREADABLE) {
        block(UNREADABLE, 'could not read the Actions permissions');
        continue;
      }
      if (!permissions.enabled && declared.enabled !== true) {
        block(null, 'Actions is disabled on this repository; declare actions.enabled: true');
        continue;
      }
      unselected = endpoint === SELECTED_ACTIONS && permissions.allowed_actions !== 'selected';
    }

    const held = (unselected ? {} : observed[endpoint.part]) as
      Record<string, unknown> | typeof UNREADABLE | undefined;
    if (held === undefined || held === UNREADABLE) {
      block(UNREADABLE, 'could not read the current value');
      continue;
    }

    const current = held[field] ?? null;
    if (same(current, wanted, UNORDERED.has(field))) continue;

    if (endpoint === ARTIFACT_RETENTION && Number(wanted) > Number(held.maximum_allowed_days)) {
      block(current, `this repository allows at most ${String(held.maximum_allowed_days)} days`);
      continue;
    }
    if (
      path === 'oidc_subject.claims' &&
      endpoint === OIDC_SUBJECT &&
      (declared.oidc_subject?.use_default ?? held.use_default) === true
    ) {
      block(
        current,
        'the default subject is in use; declare actions.oidc_subject.use_default: false',
      );
      continue;
    }

    draft(key, current, wanted, {
      risk,
      operation: current === null ? 'create' : 'update',
      payload: {
        path: endpoint.path,
        field,
        ...(unselected ? {} : { keep: storedFields(endpoint, held) }),
      },
    });
  }
}

/**
 * Variables are matched by name without case. One the policy does not name is
 * left alone, and removing one has to be spelled `absent`.
 */
function planVariables(declared: ActionsPolicy, observed: unknown, draft: Draft): void {
  for (const [name, declaration] of Object.entries(declared.variables ?? {})) {
    if (declaration === null || declaration === undefined) continue;
    const wanted: VariableSetting =
      typeof declaration === 'string' ? { value: declaration } : declaration;
    const key = `actions.variables.${name}`;
    const removal = wanted.mode === 'absent';
    const to = removal ? null : wanted.value;

    if (observed === undefined || observed === UNREADABLE) {
      draft(key, UNREADABLE, to, {
        blocked: 'could not read the existing variables',
        operation: 'update',
      });
      continue;
    }
    const current = (observed as ExistingVariable[]).find((held) => sameName(held.name, name));
    if (removal) {
      if (!current) continue;
      draft(key, current.value, null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { path: VARIABLE_PATH, variable: current.name },
      });
      continue;
    }
    if (current?.value === to) continue;
    draft(key, current?.value ?? null, to, {
      operation: current ? 'update' : 'create',
      payload: { path: VARIABLE_PATH, variable: current?.name ?? name },
    });
  }
}

function same(current: unknown, wanted: unknown, unordered: boolean): boolean {
  if (!Array.isArray(current) || !Array.isArray(wanted)) return current === wanted;
  const form = (list: unknown[]): string =>
    JSON.stringify(unordered ? list.map(String).sort() : list.map(String));
  return form(current) === form(wanted);
}
