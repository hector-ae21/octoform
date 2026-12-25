/**
 * Custom properties: the definitions an organization writes, and the values
 * its repositories answer with.
 *
 * The two are one subject because GitHub keeps them on one feature, but they
 * behave nothing alike. A value is a field on a repository. A definition is
 * written whole, and GitHub does not document what becomes of a field the
 * write leaves out.
 *
 * Since omission is undocumented, octoform sends everything back: the current
 * definition is read, the declared fields are laid over it, and the union is
 * what goes back. A definition that could not be read is a definition that
 * cannot be written, because there would be nothing to carry forward.
 */

import { blockedBy } from '../diagnostics.js';
import type { Blocked, ExistingProperty, PropertyDefinition } from '../../types/index.js';

/** How many values a select may offer, as GitHub documents the field. */
export const MAX_ALLOWED_VALUES = 200;

/** The fields of a definition, in the order the report reads them out. */
const DEFINITION_FIELDS = [
  'value_type',
  'description',
  'required',
  'default_value',
  'allowed_values',
  'values_editable_by',
  'require_explicit_values',
] as const;

/**
 * A definition as GitHub returns it, reduced to what octoform compares.
 *
 * `source_type` is kept although nothing is compared against it: a property an
 * enterprise defined is visible to the organization and refuses to be changed
 * by it, and the difference is not otherwise in the payload.
 */
export function readDefinition(raw: {
  property_name?: string;
  value_type?: string;
  description?: string | null;
  required?: boolean;
  default_value?: string | string[] | null;
  allowed_values?: string[] | null;
  values_editable_by?: string | null;
  require_explicit_values?: boolean;
  regex?: string | null;
  source_type?: string;
}): ExistingProperty | undefined {
  if (!raw.property_name || !raw.value_type) return undefined;
  return {
    name: raw.property_name,
    value_type: raw.value_type as ExistingProperty['value_type'],
    description: raw.description ?? null,
    required: raw.required === true,
    default_value: raw.default_value ?? null,
    allowed_values: raw.allowed_values ?? null,
    values_editable_by: (raw.values_editable_by ?? null) as ExistingProperty['values_editable_by'],
    require_explicit_values: raw.require_explicit_values === true,
    ...(raw.regex ? { regex: raw.regex } : {}),
    source_type: raw.source_type === 'enterprise' ? 'enterprise' : 'organization',
  };
}

/**
 * The body that creates or replaces a definition.
 *
 * A field the policy does not state, or states as `null`, takes the value the
 * organization already has, since GitHub does not document what an omitted one
 * becomes. The stored pattern goes with it while the property is still a
 * `string`. The default of a `multi_select` is always a list.
 *
 * @param declared - The definition as the configuration states it.
 * @param current - The definition as it stands, absent when creating.
 */
export function definitionBody(
  declared: PropertyDefinition,
  current: ExistingProperty | undefined,
): Record<string, unknown> {
  const type = declared.value_type ?? current?.value_type;
  const body: Record<string, unknown> = { value_type: type };

  /** An empty value is left out rather than sent. */
  const carry = <T>(field: string, stated: T | undefined, held: T | undefined): void => {
    const value = stated ?? held;
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value) && value.length === 0) return;
    body[field] = value;
  };

  carry('description', declared.description, current?.description ?? undefined);
  carry('required', declared.required ?? current?.required, undefined);
  carry('default_value', declared.default_value, current?.default_value ?? undefined);
  carry('allowed_values', declared.allowed_values, current?.allowed_values ?? undefined);
  carry(
    'values_editable_by',
    declared.values_editable_by,
    current?.values_editable_by ?? undefined,
  );
  carry(
    'require_explicit_values',
    declared.require_explicit_values ?? current?.require_explicit_values,
    undefined,
  );
  carry('regex', undefined, type === 'string' ? current?.regex : undefined);

  if (type === 'multi_select' && typeof body.default_value === 'string') {
    body.default_value = [body.default_value];
  }

  return body;
}

/**
 * Whether writing the declared definition would change anything.
 *
 * The comparison is between what stands and what the write would send, not
 * between what stands and what the file mentions: a field nobody declared can
 * still be about to change, as the pattern does when the type changes.
 */
export function sameDefinition(current: ExistingProperty, declared: PropertyDefinition): boolean {
  return comparable(definitionBody(declared, current)) === comparable(asBody(current));
}

/**
 * A body with the editors GitHub assumes when none are stored spelled out, and
 * the default of a `multi_select` as a set.
 */
function comparable(body: Record<string, unknown>): string {
  const { default_value: fallback } = body;
  return canonical({
    values_editable_by: 'org_actors',
    ...body,
    ...(Array.isArray(fallback) ? { default_value: [...new Set(fallback)].sort() } : {}),
  });
}

/** A definition in one line, for the report. */
export function describeDefinition(
  definition: PropertyDefinition | ExistingProperty | Record<string, unknown>,
): string {
  const source = definition as Record<string, unknown>;
  const parts: string[] = [];
  for (const field of DEFINITION_FIELDS) {
    const value = source[field];
    if (value === undefined || value === null || value === '') continue;
    if (field === 'value_type') {
      parts.push(String(value));
      continue;
    }
    if (typeof value === 'boolean') {
      if (value) parts.push(field);
      continue;
    }
    parts.push(`${field}=${Array.isArray(value) ? value.join('|') : String(value)}`);
  }
  return parts.join('; ');
}

/**
 * Why the declared type cannot be written over the stored one, which GitHub
 * never changes.
 */
export function typeProblem(
  declared: PropertyDefinition,
  current: ExistingProperty | undefined,
): string | undefined {
  const type = declared.value_type ?? current?.value_type;
  if (current === undefined || type === current.value_type) return undefined;
  return `GitHub does not allow changing the type of a property from ${current.value_type} to ${type}; delete it with "mode: absent" and define it again, which loses its values`;
}

/**
 * What is wrong with the definition a write would send.
 *
 * A default outside the allowed values is one GitHub refuses, whether it is the
 * declared one or the stored one, and a list longer than the documented maximum
 * is a request the endpoint has already said it will not store.
 *
 * @param declared - The definition as the configuration states it.
 * @param current - The definition as it stands, absent when creating.
 */
export function definitionProblems(
  declared: PropertyDefinition,
  current?: ExistingProperty,
): Blocked[] {
  const problems: Blocked[] = [];
  const add = (reason: string): void => {
    problems.push(blockedBy('declaration.invalid', reason));
  };

  if (declared.allowed_values && declared.allowed_values.length > MAX_ALLOWED_VALUES) {
    add(
      `declares ${declared.allowed_values.length} allowed values, and a property stores at most ${MAX_ALLOWED_VALUES}`,
    );
  }

  const body = definitionBody(declared, current);
  const allowed = body.allowed_values as string[] | undefined;
  const fallback = body.default_value as string | string[] | undefined;
  if (allowed && fallback !== undefined) {
    const missing = (Array.isArray(fallback) ? fallback : [fallback]).filter(
      (value) => value !== '' && !allowed.includes(value),
    );
    if (missing.length > 0) {
      add(
        `its default value ${missing.join(', ')} is not one of its allowed values; declare a new default_value`,
      );
    }
  }

  return problems;
}

/**
 * A read definition in the shape a write takes.
 *
 * It goes through {@link definitionBody} rather than building the record
 * itself, so that whatever that function decides to leave out it leaves out of
 * both sides. A comparison whose two halves were assembled by different code
 * is a comparison that reports differences nobody can act on.
 */
export function asBody(current: ExistingProperty): Record<string, unknown> {
  return definitionBody(
    {
      value_type: current.value_type,
      ...(current.description === null ? {} : { description: current.description }),
      required: current.required,
      ...(current.default_value === null ? {} : { default_value: current.default_value }),
      ...(current.allowed_values === null ? {} : { allowed_values: current.allowed_values }),
      ...(current.values_editable_by === null
        ? {}
        : { values_editable_by: current.values_editable_by }),
      require_explicit_values: current.require_explicit_values,
    },
    current,
  );
}

/** A stable rendering of a value, so two structures compare as their contents. */
export function canonical(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, held]) => held !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([key, held]) => `${key}:${canonical(held)}`).join(',')}}`;
}
