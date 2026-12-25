/** Following a path through a parsed document, refusing what cannot be edited through. */

import { isAlias, isMap, isScalar, isSeq, visit } from 'yaml';
import type { Node, Pair, Scalar, YAMLMap } from 'yaml';
import { external } from '../../report/format.js';
import { isNamed, keyOf } from './data.js';
import { lineOf, startOf } from './layout.js';
import { Refused } from './refused.js';
import type { EditStep, WalkFrame, WalkResult } from '../../types/index.js';

const keyName = (pair: Pair): string =>
  String((pair.key as Scalar | null)?.value ?? (pair.key as unknown));

/** Refuse what one node on the way carries that makes its text mean more than itself. */
function checkNode(text: string, node: unknown): void {
  if (node === null || typeof node !== 'object') return;
  const line = lineOf(text, startOf(node));
  if (isAlias(node)) throw new Refused('alias', 'the path goes through an alias', line);
  const { anchor, tag } = node as { anchor?: string; tag?: string };
  if (anchor) {
    const written = text.lastIndexOf(`&${anchor}`, startOf(node));
    const at = written < 0 ? line : lineOf(text, written);
    throw new Refused('anchor', 'the path goes through an anchor', at);
  }
  if (tag) throw new Refused('unsupported-layout', 'the path goes through a tag', line);
  if (isMap(node)) {
    const merge = (node as YAMLMap).items.find((pair) => keyName(pair as Pair) === '<<');
    if (merge) {
      throw new Refused(
        'merge-key',
        'the path goes through a merge key',
        lineOf(text, startOf((merge as Pair).key)),
      );
    }
  }
}

/** Refuse an anchor, alias, tag or merge key anywhere inside what is edited. */
export function checkSubtree(text: string, node: unknown): void {
  checkNode(text, node);
  if (!isMap(node) && !isSeq(node)) return;
  visit(node as Node, {
    Node(_key, child) {
      checkNode(text, child);
    },
    Alias(_key, child) {
      checkNode(text, child);
    },
  });
}

/** Whether a node is nothing: absent, written as nothing, or `null`. */
export function isEmptyNode(node: unknown): boolean {
  return node === null || node === undefined || (isScalar(node) && node.value === null);
}

/**
 * Follow a path as far as the document goes.
 *
 * @param text - The text the document was parsed from.
 * @param root - The contents of the document.
 * @param data - The same document as plain data.
 * @param steps - The path.
 * @returns The collections passed through, the node reached, and how many steps
 *   it took to reach it.
 */
export function walk(
  text: string,
  root: unknown,
  data: unknown,
  steps: readonly EditStep[],
): WalkResult {
  const frames: WalkFrame[] = [];
  let node = root;
  let value = data;
  for (const [depth, step] of steps.entries()) {
    checkNode(text, node);
    if (isEmptyNode(node)) return { frames, node, depth };
    const line = lineOf(text, startOf(node));
    const wrong = new Refused(
      'not-a-collection',
      `"${external(step.name)}" is under something that is not a ${step.kind === 'key' ? 'mapping' : 'list'}`,
      line,
    );
    let found: number[];
    if (step.kind === 'key') {
      if (!isMap(node)) throw wrong;
      found = node.items.flatMap((pair, index) =>
        keyOf([keyName(pair as Pair)], step) === undefined ? [] : [index],
      );
    } else {
      if (!isSeq(node)) throw wrong;
      node.items.forEach((item) => checkNode(text, item));
      found = (value as unknown[]).flatMap((entry, index) => (isNamed(entry, step) ? [index] : []));
    }
    if (found.length > 1) {
      throw new Refused('ambiguous', `"${external(step.name)}" is declared twice`, line);
    }
    const index = found[0];
    if (index === undefined) return { frames, node, depth };
    frames.push({ node: node as WalkFrame['node'], index });
    if (isMap(node)) {
      const pair = node.items[index] as Pair;
      checkNode(text, pair.key);
      value = (value as Record<string, unknown>)[keyName(pair)];
      node = pair.value;
    } else {
      value = (value as unknown[])[index];
      node = (node as { items: unknown[] }).items[index];
    }
  }
  checkSubtree(text, node);
  return { frames, node, depth: steps.length };
}
