/** Rewriting a block collection without losing the comments of what stays in it. */

import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar } from 'yaml';
import type { Node, Pair, YAMLMap, YAMLSeq } from 'yaml';
import { isMapping } from './data.js';
import {
  afterLine,
  column,
  contentEnd,
  countComments,
  dashOf,
  lineStart,
  pairEnd,
  startOf,
} from './layout.js';
import { itemLines, pairLines } from './render.js';
import type { TextLayout } from '../../types/index.js';

/** One entry of a block collection: a pair of a mapping or an item of a list. */
interface Entry {
  /** Where its key or its dash is. */
  readonly start: number;
  /** The offset after its last character. */
  readonly end: number;
  /** Whether it holds what a new entry asks for. */
  readonly holds: (key: string | undefined, value: unknown) => boolean;
}

function entriesOf(text: string, collection: YAMLMap | YAMLSeq): Entry[] {
  if (isMap(collection)) {
    return (collection.items as Pair[]).map((pair) => ({
      start: startOf(pair.key),
      end: pairEnd(text, pair),
      holds: (key, value) =>
        String(isScalar(pair.key) ? pair.key.value : pair.key) === key &&
        isDeepStrictEqual((pair.value as Node | null)?.toJSON() ?? null, value),
    }));
  }
  return (collection.items as Node[]).map((item, index) => ({
    start: dashOf(collection, index),
    end: contentEnd(text, item) ?? dashOf(collection, index) + 1,
    holds: (_key, value) => isDeepStrictEqual(item.toJSON(), value),
  }));
}

/**
 * The new content of a block collection, in which each entry that stays the same
 * keeps its own text, with the comments above it and beside it.
 *
 * @param collection - A block collection that holds something.
 * @param value - What replaces it: a mapping for a mapping, a list for a list.
 * @param end - Where the text being replaced ends, without a line break.
 * @returns The text from the start of the line of the first entry up to `end`, or
 *   `undefined` when there is no comment to keep or no entry that stays.
 */
export function keptLines(
  text: string,
  collection: YAMLMap | YAMLSeq,
  value: unknown,
  end: number,
  layout: TextLayout,
): string | undefined {
  const entries = entriesOf(text, collection);
  const first = entries[0];
  if (!first || countComments(text.slice(first.start, end)) === 0) return undefined;
  if (isMap(collection) ? !isMapping(value) : !Array.isArray(value)) return undefined;

  const indent = column(text, first.start);
  /** What comes before the first entry on its line, which may hold the dash of an outer list. */
  const lead = text.slice(lineStart(text, first.start), first.start);
  const nextLine = (at: number): number => afterLine(text, at - 1);
  const free = entries.map((entry, index) => {
    const before = entries[index - 1];
    const last = index === entries.length - 1;
    return {
      holds: entry.holds,
      above: before ? text.slice(nextLine(before.end), lineStart(text, entry.start)) : '',
      body: text.slice(entry.start, last ? end : nextLine(entry.end)).replace(/\r?\n$/, ''),
    };
  });

  const wanted: Array<[string | undefined, unknown]> = Array.isArray(value)
    ? value.map((item) => [undefined, item])
    : Object.entries(value as object);
  let stayed = false;
  const written = wanted.map(([key, held], position) => {
    const at = free.findIndex((entry) => entry.holds(key, held));
    const [found] = at < 0 ? [] : free.splice(at, 1);
    stayed ||= found !== undefined;
    const rendered = (): string =>
      (key === undefined ? itemLines(held, indent, layout) : pairLines(key, held, indent, layout))
        .join(layout.eol)
        .slice(indent);
    const opening = `${found?.above ?? ''}${position === 0 ? lead : ' '.repeat(indent)}`;
    return `${opening}${found?.body ?? rendered()}`;
  });
  return stayed ? written.join(layout.eol) : undefined;
}
