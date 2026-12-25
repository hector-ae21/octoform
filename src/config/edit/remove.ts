/** The splices that take a pair or an item out of a collection. */

import { isMap, isSeq } from 'yaml';
import type { Pair, YAMLSeq } from 'yaml';
import { itemSpan } from './insert.js';
import { afterColon, afterLine, contentEnd, dashOf, lineOf, lineStart, startOf } from './layout.js';
import { Refused } from './refused.js';
import type { TextLayout, TextSplice, WalkFrame } from '../../types/index.js';

/** Whether a removal that reaches the end also has to take the line break before it. */
function lineRemoval(text: string, start: number, end: number, layout: TextLayout): TextSplice {
  const open = end === text.length && !text.endsWith('\n') && start > 0;
  return { start: open ? start - layout.eol.length : start, end, text: '' };
}

/** Removals that touch, as one. */
function joined(text: string, ranges: Array<[number, number]>, layout: TextLayout): TextSplice[] {
  const merged: Array<[number, number]> = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => lineRemoval(text, start, end, layout));
}

/** The lines of one pair or item of a block collection, or nothing when it shares its first. */
function ownLines(text: string, { node, index }: WalkFrame): [number, number] | undefined {
  const start = isSeq(node) ? dashOf(node, index) : itemSpan(text, node, index)[0];
  if (text.slice(lineStart(text, start), start).trim() !== '') return undefined;
  const item = node.items[index];
  const end = isMap(node) ? itemSpan(text, node, index)[1] : (contentEnd(text, item) ?? start + 1);
  return [lineStart(text, start), afterLine(text, end - 1)];
}

/** Take some items out of a flow collection, keeping the rest as it is. */
function fromFlow(text: string, node: WalkFrame['node'], removed: readonly number[]): TextSplice[] {
  const spans = node.items.map((_item, index) => itemSpan(text, node, index));
  const refuseComment = (start: number, end: number): void => {
    if (text.slice(start, end).includes('#')) {
      throw new Refused(
        'unsupported-layout',
        'there are comments among the entries of a flow collection',
        lineOf(text, start),
      );
    }
  };

  if (removed.length === spans.length) {
    const start = startOf(node) + 1;
    const end = (contentEnd(text, node) as number) - 1;
    refuseComment(start, end);
    return [{ start, end, text: '' }];
  }

  const ranges = removed.map((index): [number, number] => {
    const [start, end] = spans[index] as [number, number];
    const next = spans.findIndex((_span, i) => i > index && !removed.includes(i));
    if (next >= 0) {
      const following = (spans[index + 1] as [number, number])[0];
      refuseComment(end, following);
      return [start, following];
    }
    const previous = (spans[index - 1] as [number, number])[1];
    refuseComment(previous, start);
    return [previous, end];
  });
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => ({ start, end, text: '' }));
}

/** The line of the key of a pair, when nothing comes before the key on it. */
function keyLine(text: string, { node, index }: WalkFrame): [number, number] | undefined {
  const [start] = itemSpan(text, node, index);
  const from = lineStart(text, start);
  return text.slice(from, start).trim() === '' ? [from, afterLine(text, start)] : undefined;
}

/**
 * Remove the pair a path ends at. A block mapping left with no key would read as
 * `null`, so the key that holds it goes too, and so on upwards, except for the
 * first `keep` steps of the path, where it is written as `{}`. Above the pair
 * itself only the lines of the keys are removed, so the comments between stay.
 *
 * @param frames - The collections the path goes through, the last one holding
 *   what is removed.
 * @param keep - The number of leading steps that are never removed.
 */
export function removeLast(
  text: string,
  frames: readonly WalkFrame[],
  keep: number,
  layout: TextLayout,
): TextSplice[] {
  let level = frames.length - 1;
  const target = frames[level] as WalkFrame;
  if (target.node.flow) return fromFlow(text, target.node, [target.index]);
  if (target.node.items.length > 1) return fromBlock(text, target, [target.index], layout);

  const dropped: Array<[number, number]> = [];
  let lines = ownLines(text, target);
  while (level > 0) {
    const inner = frames[level] as WalkFrame;
    const holder = frames[level - 1] as WalkFrame;
    if (!lines || !isMap(inner.node) || !isMap(holder.node) || holder.node.flow) break;
    const header = keyLine(text, holder);
    if (level - 1 < keep || !header) break;
    dropped.push(lines);
    lines = header;
    level -= 1;
    if (holder.node.items.length > 1) return joined(text, [...dropped, lines], layout);
  }

  const inner = frames[level] as WalkFrame;
  const holder = frames[level - 1];
  const written = isSeq(inner.node) ? '[]' : '{}';
  if (holder && isMap(holder.node) && lines) {
    const colon = afterColon(text, holder.node.items[holder.index] as Pair);
    const removals = joined(text, [...dropped, lines], layout);
    return [{ start: colon, end: colon, text: ` ${written}` }, ...removals];
  }
  const start = isSeq(inner.node) ? dashOf(inner.node, 0) : itemSpan(text, inner.node, 0)[0];
  const end =
    level < frames.length - 1
      ? afterColon(text, inner.node.items[0] as Pair)
      : (contentEnd(text, inner.node) as number);
  return [{ start, end, text: written }, ...joined(text, dropped, layout)];
}

/** Remove items of a list, or pairs of a mapping, that do not leave it empty. */
export function fromBlock(
  text: string,
  frame: WalkFrame,
  indexes: readonly number[],
  layout: TextLayout,
): TextSplice[] {
  const ranges = indexes.map((index): [number, number] => {
    const lines = ownLines(text, { node: frame.node, index });
    if (lines) return lines;
    const [start, end] = itemSpan(text, frame.node, index);
    const next = frame.node.items[index + 1];
    const following = next && isMap(frame.node) ? itemSpan(text, frame.node, index + 1)[0] : 0;
    if (following && /^[ \t]*(#[^\n]*)?\r?\n[ \t]*$/.test(text.slice(end, following))) {
      return [start, following];
    }
    throw new Refused(
      'unsupported-layout',
      'what is removed shares its line with a dash',
      lineOf(text, start),
    );
  });
  return joined(text, ranges, layout);
}

/** Remove some items of a list, which is written as `[]` when none is left. */
export function removeItems(
  text: string,
  holder: WalkFrame,
  sequence: YAMLSeq,
  indexes: readonly number[],
  layout: TextLayout,
): TextSplice[] {
  const frame: WalkFrame = { node: sequence, index: 0 };
  if (sequence.flow) return fromFlow(text, sequence, indexes);
  if (indexes.length < sequence.items.length) return fromBlock(text, frame, indexes, layout);
  const colon = afterColon(text, holder.node.items[holder.index] as Pair);
  const start = lineStart(text, dashOf(sequence, 0));
  const end = afterLine(text, (contentEnd(text, sequence) as number) - 1);
  return [{ start: colon, end: colon, text: ' []' }, lineRemoval(text, start, end, layout)];
}
