import type { Leaf } from '../types/index.js';

/**
 * Every value of a tree of mappings that is not itself a mapping with keys: a
 * list and an empty mapping are leaves.
 *
 * @param mapping - The tree.
 * @param prefix - What comes before each path.
 */
export function leavesOf(mapping: object, prefix = ''): Leaf[] {
  return Object.entries(mapping).flatMap(([key, value]) => {
    const path = `${prefix}${key}`;
    const nested = typeof value === 'object' && value !== null && !Array.isArray(value);
    return nested && Object.keys(value).length > 0
      ? leavesOf(value, `${path}.`)
      : [{ path, mapping, key, value }];
  });
}
