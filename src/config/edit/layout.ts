/** Where the nodes of a parsed YAML document are in its text, and how it is indented. */

import { Lexer, isAlias, isMap, isScalar, isSeq, visit } from 'yaml';
import type { Document, Pair, Scalar, YAMLMap, YAMLSeq } from 'yaml';
import type { TextLayout } from '../../types/index.js';

/** The offset where the line of a position starts. */
export function lineStart(text: string, at: number): number {
  return text.lastIndexOf('\n', at - 1) + 1;
}

/** The offset after the line break that ends the line of a position. */
export function afterLine(text: string, at: number): number {
  const found = text.indexOf('\n', at);
  return found < 0 ? text.length : found + 1;
}

export function column(text: string, at: number): number {
  return at - lineStart(text, at);
}

export function lineOf(text: string, at: number): number {
  return text.slice(0, at).split('\n').length;
}

/** How many comments a YAML text holds. */
export function countComments(text: string): number {
  /** What the lexer puts before the source of a plain or block scalar, which may hold `#`. */
  const scalarMark = '\u001f';
  let count = 0;
  let scalar = false;
  for (const token of new Lexer().lex(text)) {
    if (!scalar && token.startsWith('#')) count += 1;
    scalar = token === scalarMark;
  }
  return count;
}

/** Where a node starts, or `0` for one the parser gave no position. */
export function startOf(node: unknown): number {
  return (node as { range?: [number, number, number] } | null)?.range?.[0] ?? 0;
}

function endOf(node: unknown): number {
  return (node as { range?: [number, number, number] } | null)?.range?.[1] ?? 0;
}

/** The offset after the `:` of a pair, or the end of its key when it has none. */
export function afterColon(text: string, pair: Pair): number {
  const colon = /[ \t\r\n]*:/y;
  colon.lastIndex = endOf(pair.key);
  return colon.test(text) ? colon.lastIndex : endOf(pair.key);
}

/** The offset of the `-` of one item of a block sequence. */
export function dashOf(sequence: YAMLSeq, index: number): number {
  const token = sequence.srcToken as
    { items?: Array<{ start: Array<{ type: string; offset: number }> }> } | undefined;
  const dashes = (token?.items ?? []).flatMap((item) =>
    item.start.filter((part) => part.type === 'seq-item-ind'),
  );
  return dashes[index]?.offset ?? 0;
}

/**
 * The offset after the last character of a node's own text, without the comments
 * and blank lines that follow it, or `undefined` for a value written as nothing.
 */
export function contentEnd(text: string, node: unknown): number | undefined {
  if (node === null || node === undefined) return undefined;
  if (isMap(node) || isSeq(node)) {
    if (node.flow) return endOf(node);
    if (isMap(node)) {
      const last = node.items.at(-1);
      return last ? pairEnd(text, last as Pair) : endOf(node);
    }
    const index = node.items.length - 1;
    return contentEnd(text, node.items[index]) ?? dashOf(node, index) + 1;
  }
  const start = startOf(node);
  let end = endOf(node);
  if (start === end) return undefined;
  if (isAlias(node) || (isScalar(node) && keepsBlankLines(text, node as Scalar))) return end;
  while (end > start && /\s/.test(text[end - 1] as string)) end -= 1;
  return end;
}

function keepsBlankLines(text: string, node: Scalar): boolean {
  if (node.type !== 'BLOCK_LITERAL' && node.type !== 'BLOCK_FOLDED') return false;
  return /^[|>][0-9-]*\+/.test(text.slice(startOf(node), startOf(node) + 4));
}

/** The offset after the last character of a pair. */
export function pairEnd(text: string, pair: Pair): number {
  return contentEnd(text, pair.value) ?? afterColon(text, pair);
}

/** Whether a node is a mapping or a sequence written in block style. */
export function isBlock(node: unknown): node is YAMLMap | YAMLSeq {
  return (isMap(node) || isSeq(node)) && !node.flow;
}

/** How a document breaks lines, indents and quotes, taken from what it holds. */
export function layoutOf(text: string, document: Document): TextLayout {
  let step: number | undefined;
  let listOffset: number | undefined;
  let gap: number | undefined;
  visit(document, {
    Pair(_key, pair) {
      const value = pair.value;
      if (!isBlock(value) || value.items.length === 0) return;
      const keyColumn = column(text, startOf(pair.key));
      if (isSeq(value)) listOffset ??= column(text, dashOf(value, 0)) - keyColumn;
      else step ??= column(text, startOf((value.items[0] as Pair).key)) - keyColumn;
    },
    Seq(_key, sequence) {
      const first = sequence.items[0];
      if (sequence.flow || !isMap(first) || first.flow || first.items.length === 0) return;
      const key = startOf((first.items[0] as Pair).key);
      const dash = dashOf(sequence, 0);
      if (lineStart(text, key) === lineStart(text, dash)) gap ??= key - dash;
    },
  });
  const root = document.contents;
  const quoted = isMap(root) && root.flow ? (root.items[0]?.key as Scalar | undefined)?.type : '';
  const width = step ?? (listOffset || 2);
  return {
    eol: /^[^\n]*\r\n/.test(text) ? '\r\n' : '\n',
    step: width,
    listOffset: listOffset ?? width,
    gap: gap ?? 2,
    json: quoted === 'QUOTE_DOUBLE',
  };
}
