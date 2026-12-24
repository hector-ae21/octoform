import { findName } from '../core/names.js';
import type { Field, ObjectShape, ValueShape } from '../types/index.js';

/**
 * Fold one configuration layer onto the layer beneath it, combining every
 * field as its declaration in the shape says.
 *
 * A field `over` leaves out keeps the value of `base`, and so does an empty
 * one: a `null` in a field that combines by key, as a union or by appending
 * says nothing, and the result has no such key when there is nothing to keep.
 * A `null` anywhere else wins, which is how a narrower layer cancels a single
 * value, a replaced list or one entry of a map. A key the shape does not
 * declare is taken whole from the more specific layer that has it. Neither
 * input is modified.
 *
 * @param shape - Declaration of the object both layers hold.
 * @param base - The wider layer.
 * @param over - The more specific layer.
 * @returns The combined layer.
 */
export function mergeByShape<T extends object>(
  shape: ObjectShape,
  base: T | undefined,
  over: T | undefined,
): T {
  return mergeObject(shape, mergeObject(shape, {}, { ...base }), { ...over }) as T;
}

/**
 * Entries are collected in a `Map` and materialized with `Object.fromEntries`,
 * so that a user-chosen name such as `__proto__` stays an ordinary own key.
 */
function mergeObject(
  shape: ObjectShape,
  base: Record<string, unknown>,
  over: Record<string, unknown>,
): Record<string, unknown> {
  const merged = new Map(Object.entries(base).filter(([, value]) => value !== undefined));
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue;
    const field = Object.hasOwn(shape.fields, key) ? shape.fields[key] : undefined;
    if (!field) {
      merged.set(key, value);
      continue;
    }
    if (field.merge === 'not-layered' || (value === null && saysNothing(field))) continue;
    merged.set(key, mergeField(field, merged.get(key), value));
  }
  return Object.fromEntries(merged);
}

/** Whether an empty value of this field is silence rather than a cancellation. */
function saysNothing(field: Field): boolean {
  return (
    field.merge === 'merge-by-key' || field.merge === 'union' || field.merge === 'ordered-append'
  );
}

function mergeField(field: Field, base: unknown, over: unknown): unknown {
  switch (field.merge) {
    case 'union':
      return [...new Set([...entries(base), ...entries(over)])];
    case 'ordered-append':
      return [...entries(over), ...entries(base)];
    case 'merge-by-key':
      return mergeByKey(field.shape, base, over);
    default:
      return over;
  }
}

function mergeByKey(shape: ValueShape, base: unknown, over: unknown): unknown {
  if (!isMapping(over)) return over;
  const inherited = isMapping(base) ? base : {};
  if (shape.kind === 'object') return mergeObject(shape.of(), inherited, over);
  if (shape.kind === 'map') return mergeMap(shape, inherited, over);
  return over;
}

function mergeMap(
  shape: ValueShape & { kind: 'map' },
  base: Record<string, unknown>,
  over: Record<string, unknown>,
): Record<string, unknown> {
  const valueShape = shape.of();
  const merged = new Map(Object.entries(base).filter(([, value]) => value !== undefined));
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue;
    const held = shape.foldsCase ? findName(merged.keys(), key) : key;
    const inherited = held === undefined ? undefined : merged.get(held);
    if (held !== undefined && held !== key) merged.delete(held);
    merged.set(
      key,
      valueShape.kind === 'object' && isMapping(value)
        ? mergeObject(valueShape.of(), isMapping(inherited) ? inherited : {}, value)
        : value,
    );
  }
  return Object.fromEntries(merged);
}

function entries(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
