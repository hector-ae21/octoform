/** The splices that write a value that is new or replaces another. */

import { isMap, isScalar, isSeq } from 'yaml';
import type { Pair, Scalar, YAMLMap, YAMLSeq } from 'yaml';
import { isMapping } from './data.js';
import { keptLines } from './keep.js';
import {
  afterColon,
  afterLine,
  column,
  contentEnd,
  dashOf,
  isBlock,
  lineStart,
  pairEnd,
  startOf,
} from './layout.js';
import {
  blockLines,
  isInline,
  itemLines,
  pairLines,
  renderFlow,
  renderFlowPair,
  renderInline,
} from './render.js';
import type { TextLayout, TextSplice } from '../../types/index.js';

/** Whole lines put in at the start of a line, leaving a missing final newline missing. */
function lineInsertion(
  text: string,
  at: number,
  lines: readonly string[],
  layout: TextLayout,
): TextSplice {
  const body = lines.join(layout.eol);
  const open = at === text.length && text !== '' && !text.endsWith('\n');
  return { start: at, end: at, text: open ? `${layout.eol}${body}` : `${body}${layout.eol}` };
}

/** Where one item of a collection starts and ends, without its comments. */
export function itemSpan(
  text: string,
  collection: YAMLMap | YAMLSeq,
  index: number,
): [number, number] {
  const item = collection.items[index];
  if (isMap(collection)) {
    const pair = item as Pair;
    return [startOf(pair.key), pairEnd(text, pair)];
  }
  const start = startOf(item);
  return [start, contentEnd(text, item) ?? start];
}

/**
 * One more pair or item after the last of a collection.
 *
 * @param key - The key of a pair; `undefined` adds an item to a list.
 */
export function append(
  text: string,
  collection: YAMLMap | YAMLSeq,
  key: string | undefined,
  value: unknown,
  layout: TextLayout,
): TextSplice[] {
  const count = collection.items.length;
  if (!collection.flow) {
    const after = afterLine(text, (contentEnd(text, collection) as number) - 1);
    const lines =
      key === undefined
        ? itemLines(value, column(text, dashOf(collection as YAMLSeq, 0)), layout)
        : pairLines(key, value, column(text, itemSpan(text, collection, 0)[0]), layout);
    return [lineInsertion(text, after, lines, layout)];
  }

  const written =
    key === undefined ? renderFlow(value, layout) : renderFlowPair(key, value, layout);
  const [open, close] = [startOf(collection), (contentEnd(text, collection) as number) - 1];
  if (count === 0) {
    const inner = text.slice(open + 1, close);
    const padded = key === undefined ? written : ` ${written} `;
    return inner.trim() === ''
      ? [{ start: open + 1, end: close, text: padded }]
      : [{ start: close, end: close, text: written }];
  }

  const [start, end] = itemSpan(text, collection, count - 1);
  const indent = text.slice(lineStart(text, start), start);
  if (indent.trim() !== '' || afterLine(text, end) > close) {
    return [{ start: end, end, text: `, ${written}` }];
  }
  const comma = /[ \t]*,/y;
  comma.lastIndex = end;
  const trailing = comma.test(text);
  const line = lineInsertion(
    text,
    afterLine(text, end),
    [`${indent}${written}${trailing ? ',' : ''}`],
    layout,
  );
  return trailing ? [line] : [{ start: end, end, text: ',' }, line];
}

/**
 * Write a value in the place of the one a pair holds. In a block collection
 * replaced by one of its kind, the entries that stay keep their comments.
 */
export function replaceValue(
  text: string,
  collection: YAMLMap,
  pair: Pair,
  value: unknown,
  layout: TextLayout,
): TextSplice[] {
  const old = pair.value;
  const colon = afterColon(text, pair);
  const end = contentEnd(text, old);
  const quoting = isScalar(old) ? (old as Scalar).type : undefined;

  if (collection.flow) {
    const written = renderFlow(value, layout, quoting);
    if (end !== undefined) return [{ start: startOf(old), end, text: written }];
    const separator = text[colon - 1] === ':' ? ' ' : ': ';
    return [{ start: colon, end: colon, text: `${separator}${written}` }];
  }

  const keyColumn = column(text, startOf(pair.key));
  const offset = Array.isArray(value) ? layout.listOffset : layout.step;

  if (isBlock(old)) {
    const first = isSeq(old) ? dashOf(old, 0) : itemSpan(text, old, 0)[0];
    const lines = {
      start: lineStart(text, first),
      end: afterLine(text, (end as number) - 1),
    };
    const open = lines.end === text.length && !text.endsWith('\n');
    if (isInline(value)) {
      const before = open ? lines.start - layout.eol.length : lines.start;
      return [
        { start: colon, end: colon, text: ` ${renderInline(value, layout)}` },
        { start: before, end: lines.end, text: '' },
      ];
    }
    const sameKind = Array.isArray(value) === isSeq(old);
    const indent = sameKind ? column(text, first) : keyColumn + offset;
    const written =
      (sameKind ? keptLines(text, old, value, lines.end, layout) : undefined) ??
      blockLines(value, indent, layout).join(layout.eol);
    return [{ ...lines, text: open ? written : `${written}${layout.eol}` }];
  }

  if (isMap(old) || isSeq(old)) {
    return [{ start: startOf(old), end: end as number, text: renderFlow(value, layout) }];
  }

  const header =
    isScalar(old) && end !== undefined && /^[|>]/.test(text.slice(startOf(old), end))
      ? /[ \t]+#[^\r\n]*/.exec(text.slice(startOf(old), afterLine(text, startOf(old))))?.[0]
      : undefined;

  if (isInline(value)) {
    const written = renderInline(value, layout, quoting);
    if (end === undefined) return [{ start: colon, end: colon, text: ` ${written}` }];
    return [{ start: startOf(old), end, text: `${written}${header ?? ''}` }];
  }

  const lines = blockLines(value, keyColumn + offset, layout);
  if (end === undefined) {
    return [lineInsertion(text, afterLine(text, colon), lines, layout)];
  }
  const sameLine = lineStart(text, startOf(old)) === lineStart(text, colon);
  const removed = sameLine
    ? { start: colon, end, text: header ?? '' }
    : { start: lineStart(text, startOf(old)), end: afterLine(text, end - 1), text: '' };
  const after = afterLine(text, end - 1);
  return [removed, lineInsertion(text, after, lines, layout)];
}

/** Write a value in the place of one item of a list. */
export function replaceItem(
  text: string,
  sequence: YAMLSeq,
  index: number,
  value: unknown,
  layout: TextLayout,
): TextSplice[] {
  if (sequence.flow) {
    const [start, end] = itemSpan(text, sequence, index);
    return [{ start, end, text: renderFlow(value, layout) }];
  }
  const dash = dashOf(sequence, index);
  const item = sequence.items[index];
  const end = contentEnd(text, item) ?? dash + 1;
  if (isMap(item) && !item.flow && lineStart(text, itemSpan(text, item, 0)[0]) <= dash) {
    const kept = keptLines(text, item, value, end, layout);
    if (kept !== undefined) return [{ start: lineStart(text, dash), end, text: kept }];
  }
  const [first = '', ...rest] = itemLines(value, column(text, dash), layout);
  return [{ start: dash, end, text: [first.trimStart(), ...rest].join(layout.eol) }];
}

/** A new collection where a document holds nothing at all. */
export function writeRoot(text: string, value: unknown, layout: TextLayout): TextSplice[] {
  if (!isMapping(value)) return [];
  return [lineInsertion(text, text.length, blockLines(value, 0, layout), layout)];
}
