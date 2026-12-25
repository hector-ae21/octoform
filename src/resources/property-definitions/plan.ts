/** Which changes close the difference for custom property definitions. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import {
  asBody,
  definitionBody,
  definitionProblems,
  describeDefinition,
  sameDefinition,
  typeProblem,
} from './model.js';
import { allOf, blockedBy } from '../diagnostics.js';
import type { Draft } from '../drafts.js';
import type {
  ExistingProperty,
  OrganizationPolicy,
  OwnerKind,
  PropertyDefinition,
  Risk,
} from '../../types/index.js';

/**
 * Custom property definitions, which are the organization's half of a feature
 * whose other half is a field on every repository.
 *
 * Unreadable definitions block every one of them rather than only the ones
 * that look different, and for a reason particular to this endpoint: what it
 * does with an omitted field is undocumented. Writing a definition without the
 * one that stands is not an uninformed change to one field, it is an
 * uninformed change to all of them.
 */
export function planDefinitions(
  ownerKind: OwnerKind,
  existing: Record<string, ExistingProperty> | undefined,
  policy: OrganizationPolicy,
  draft: Draft,
): void {
  for (const [name, declared] of Object.entries(policy.properties ?? {})) {
    if (!isManaged(declared)) continue;
    const key = `organization.properties.${name}`;
    const wanted = declared as PropertyDefinition;
    const removing = wanted.mode === 'absent';

    if (ownerKind === 'user') {
      draft(key, null, describeDefinition(wanted), {
        ...blockedBy(
          'unsupported.owner-kind',
          'custom properties are an organization feature, and a personal account has none',
        ),
      });
      continue;
    }

    if (existing === undefined) {
      draft(key, UNREADABLE, describeDefinition(wanted), {
        ...blockedBy(
          'read.incomplete',
          'could not read the current custom property definitions, and writing one replaces every field of it',
        ),
      });
      continue;
    }

    const current = existing[name];

    if (removing) {
      if (current === undefined) continue;
      draft(key, describeDefinition(current), null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { property: name, remove: true },
      });
      continue;
    }

    const retyped =
      current?.source_type === 'enterprise' ? undefined : typeProblem(wanted, current);
    const refused = retyped
      ? blockedBy('unsupported.value', retyped)
      : allOf(definitionProblems(wanted, current));
    if (refused) {
      draft(
        key,
        current === undefined ? null : describeDefinition(current),
        describeDefinition(wanted),
        refused,
      );
      continue;
    }

    if (current?.source_type === 'enterprise') {
      draft(key, describeDefinition(current), describeDefinition(wanted), {
        ...blockedBy(
          'unsupported.enforced',
          'defined by the enterprise, so the organization cannot change it',
        ),
      });
      continue;
    }

    if (current !== undefined && sameDefinition(current, wanted)) continue;

    const body = definitionBody(wanted, current);
    draft(
      key,
      current === undefined ? null : describeDefinition(asBody(current)),
      describeDefinition(body),
      {
        operation: current === undefined ? 'create' : 'update',
        risk: definitionRisk(current, body),
        payload: { property: name, body },
      },
    );
  }
}

/**
 * What a definition change costs, which is not measured by how many fields it
 * touches.
 *
 * A definition that demands a value asks something of every repository the
 * organization owns, and dropping an allowed value leaves whichever
 * repositories hold it holding one the definition no longer offers. Everything
 * else — a description, a new property nobody has to answer — changes what the
 * settings page shows and nothing else.
 */
function definitionRisk(
  current: ExistingProperty | undefined,
  body: Record<string, unknown>,
): Risk {
  if (body.required === true || body.require_explicit_values === true) return 'sensitive';

  const before = current?.allowed_values ?? null;
  const after = (body.allowed_values as string[] | undefined) ?? null;
  if (before && after && before.some((value) => !after.includes(value))) return 'sensitive';

  return 'normal';
}
