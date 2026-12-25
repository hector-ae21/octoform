/**
 * The meaning of an edit on plain data, independent of how any text is written.
 * It is what the edited text is held to.
 */

import { isDeepStrictEqual } from 'node:util';
import { findName } from '../../core/names.js';
import { listItemForm } from '../identity.js';
import type { EditOperation, EditStep } from '../../types/index.js';

export function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The key a mapping holds for a step, under the spelling the mapping uses. */
export function keyOf(
  keys: readonly string[],
  step: EditStep & { kind: 'key' },
): string | undefined {
  if (keys.includes(step.name)) return step.name;
  return step.foldsCase ? findName(keys, step.name) : undefined;
}

/** Whether a list entry is the one a step names. */
export function isNamed(entry: unknown, step: EditStep & { kind: 'entry' }): boolean {
  if (!isMapping(entry)) return false;
  const written = step.identity.written(entry);
  return (
    written !== undefined &&
    written !== null &&
    step.identity.same(String(written)) === step.identity.named(step.name)
  );
}

/** Whether two items of the list a path ends at are one to GitHub. */
export function sameItem(steps: readonly EditStep[], left: unknown, right: unknown): boolean {
  if (typeof left !== 'string' || typeof right !== 'string') return left === right;
  const form = listItemForm(steps.at(-1)?.name ?? '');
  return form(left) === form(right);
}

/** The value at the end of a path, or `undefined` when the path is not all there. */
export function valueAt(data: unknown, steps: readonly EditStep[]): unknown {
  let value = data;
  for (const step of steps) {
    if (step.kind === 'key') {
      if (!isMapping(value)) return undefined;
      const key = keyOf(Object.keys(value), step);
      value = key === undefined ? undefined : value[key];
    } else {
      value = Array.isArray(value) ? value.find((entry) => isNamed(entry, step)) : undefined;
    }
  }
  return value;
}

/** A mapping with one key holding another value, or without it for `undefined`. */
function withKey(
  data: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  const entries = new Map(Object.entries(data));
  if (value === undefined) entries.delete(key);
  else entries.set(key, value);
  return Object.fromEntries(entries);
}

/** The value a list entry becomes when it is set, which keeps its name. */
export function namedEntry(value: unknown, step: EditStep & { kind: 'entry' }): unknown {
  if (!isMapping(value) || Object.hasOwn(value, step.identity.field)) return value;
  return { [step.identity.field]: step.name, ...value };
}

/**
 * What a document holds after an edit. Nothing is removed beside what the edit
 * names, so a mapping can be left empty.
 *
 * @param data - The document before; it is not modified.
 * @param steps - The path to what is edited.
 * @param edit - What to do there.
 * @returns The new document, or the same one when the edit says nothing new.
 */
export function applyEdit(data: unknown, steps: readonly EditStep[], edit: EditOperation): unknown {
  const [step, ...rest] = steps;
  if (!step) return data;
  const removes = edit.op === 'unset' || edit.op === 'remove';

  if (step.kind === 'key') {
    if (removes && !isMapping(data)) return data;
    const mapping = isMapping(data) ? data : {};
    const key = keyOf(Object.keys(mapping), step) ?? step.name;
    const held = Object.hasOwn(mapping, key) ? mapping[key] : undefined;
    if (removes && held === undefined) return data;
    const next = rest.length > 0 ? applyEdit(held, rest, edit) : applyHere(held, steps, edit);
    return isDeepStrictEqual(next, held) ? data : withKey(mapping, key, next);
  }

  if (removes && !Array.isArray(data)) return data;
  const list: unknown[] = Array.isArray(data) ? data : [];
  const at = list.findIndex((entry) => isNamed(entry, step));
  if (removes && at < 0) return data;
  const held = at < 0 ? { [step.identity.field]: step.name } : list[at];
  if (rest.length === 0 && edit.op === 'unset') return list.filter((_entry, i) => i !== at);
  const next =
    rest.length > 0
      ? applyEdit(held, rest, edit)
      : edit.op === 'set'
        ? namedEntry(edit.value, step)
        : held;
  if (at < 0) return [...list, next];
  return isDeepStrictEqual(next, held) ? data : list.map((entry, i) => (i === at ? next : entry));
}

/** The value of the addressed key after the edit, `undefined` when the key goes. */
function applyHere(held: unknown, steps: readonly EditStep[], edit: EditOperation): unknown {
  switch (edit.op) {
    case 'set':
      return edit.value;
    case 'unset':
      return undefined;
    case 'add': {
      const list: unknown[] = Array.isArray(held) ? held : [];
      return list.some((item) => sameItem(steps, item, edit.value)) ? held : [...list, edit.value];
    }
    case 'remove':
      return Array.isArray(held) ? held.filter((item) => !sameItem(steps, item, edit.value)) : held;
  }
}
