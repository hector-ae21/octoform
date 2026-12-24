/** Labels, between the shape a policy declares and the one GitHub stores. */

import type { ExistingLabel, LabelPolicy } from '../../types/index.js';

/**
 * A label colour as GitHub stores it: six lower-case hex digits, no `#`.
 *
 * A policy may write it either way and in either case. Normalising here is
 * what stops `#D73A4A` and `d73a4a` reading as a difference that gets planned
 * on every run and applied to no effect.
 */
export function normalizeColor(color: string): string {
  return color.replace(/^#/, '').toLowerCase();
}

/** Whether a stored label already says everything the policy declares. */
export function sameLabel(current: ExistingLabel, declared: LabelPolicy): boolean {
  if (current.name !== declared.name) return false;
  if (declared.color !== undefined && current.color !== normalizeColor(declared.color)) {
    return false;
  }
  if (declared.description !== undefined && (current.description ?? '') !== declared.description) {
    return false;
  }
  return true;
}

/** A label in one line, for the report. */
export function describeLabel(label: LabelPolicy | ExistingLabel): string {
  const parts = [label.name];
  if (label.color) parts.push(`#${normalizeColor(label.color)}`);
  if (label.description) parts.push(label.description);
  return parts.join(' ');
}

/**
 * A label as GitHub returns it, reduced to what octoform compares.
 *
 * Paired with {@link labelBody} so the two directions are written next to each
 * other: a field readable under one name and written under another is the
 * defect this pairing exists to make visible.
 */
export function readLabel(raw: {
  name?: string;
  color?: string;
  description?: string | null;
  default?: boolean;
}): ExistingLabel | undefined {
  if (!raw.name) return undefined;
  return {
    name: raw.name,
    color: normalizeColor(raw.color ?? ''),
    description: raw.description ?? null,
    default: raw.default === true,
  };
}

/** The request body that creates or updates a label. */
export function labelBody(declared: LabelPolicy, current?: string): Record<string, unknown> {
  return {
    ...(current === undefined ? { name: declared.name } : {}),
    ...(current !== undefined && current !== declared.name ? { new_name: declared.name } : {}),
    ...(declared.color === undefined ? {} : { color: normalizeColor(declared.color) }),
    ...(declared.description === undefined ? {} : { description: declared.description }),
  };
}
