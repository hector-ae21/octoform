/** Writing the YAML of the values an edit adds. */

import { parse, stringify } from 'yaml';
import { isMapping } from './data.js';
import type { TextLayout } from '../../types/index.js';

/** Whether a text reads back as the string it was written for. */
function reads(source: string, value: unknown, at: (parsed: unknown) => unknown): boolean {
  try {
    return at(parse(source, { logLevel: 'error' })) === value;
  } catch {
    return false;
  }
}

/**
 * One scalar on one line.
 *
 * @param value - A string, number, boolean or `null`.
 * @param where - Inside a flow collection, as a key, or as a block value.
 * @param layout - The layout of the document.
 * @param quoting - The type of the scalar it replaces, whose quoting it keeps.
 */
export function renderScalar(
  value: unknown,
  where: 'block' | 'flow' | 'key',
  layout: TextLayout,
  quoting?: string,
): string {
  const inJson = layout.json && where !== 'block';
  if (typeof value !== 'string') return value === null ? 'null' : JSON.stringify(value);
  if (inJson || quoting === 'QUOTE_DOUBLE') return JSON.stringify(value);
  const fits = (source: string): boolean => {
    if (/[\r\n]/.test(source)) return false;
    if (where === 'flow')
      return reads(`[${source}]`, value, (parsed) => {
        const list = parsed as unknown[];
        return list.length === 1 ? list[0] : undefined;
      });
    if (where === 'key')
      return reads(`${source}: 1`, value, (parsed) => Object.keys(parsed as object)[0]);
    return reads(`k: ${source}`, value, (parsed) => (parsed as { k: unknown }).k);
  };
  if (quoting === 'QUOTE_SINGLE') {
    const single = `'${value.replaceAll("'", "''")}'`;
    if (!/[\p{Cc}]/u.test(value) && fits(single)) return single;
  }
  const written = stringify(value, { lineWidth: 0 }).replace(/\n$/, '');
  return fits(written) ? written : JSON.stringify(value);
}

/** Whether a value is written beside its key rather than under it. */
export function isInline(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return !isMapping(value) || Object.keys(value).length === 0;
}

/** A value in flow style. */
export function renderFlow(value: unknown, layout: TextLayout, quoting?: string): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => renderFlow(item, layout)).join(', ')}]`;
  }
  if (!isMapping(value)) return renderScalar(value, 'flow', layout, quoting);
  const pairs = Object.entries(value).map(([key, held]) => renderFlowPair(key, held, layout));
  return pairs.length === 0 ? '{}' : `{ ${pairs.join(', ')} }`;
}

export function renderFlowPair(key: string, value: unknown, layout: TextLayout): string {
  return `${renderScalar(key, 'key', layout)}: ${renderFlow(value, layout)}`;
}

/** A value written beside a key or a dash in a block collection. */
export function renderInline(value: unknown, layout: TextLayout, quoting?: string): string {
  return isMapping(value) || Array.isArray(value)
    ? renderFlow(value, layout)
    : renderScalar(value, 'block', layout, quoting);
}

/** The lines of one pair of a block mapping at a column. */
export function pairLines(
  key: string,
  value: unknown,
  indent: number,
  layout: TextLayout,
): string[] {
  const head = `${' '.repeat(indent)}${renderScalar(key, 'key', { ...layout, json: false })}:`;
  if (isInline(value)) return [`${head} ${renderInline(value, layout)}`];
  const offset = Array.isArray(value) ? layout.listOffset : layout.step;
  return [head, ...blockLines(value, indent + offset, layout)];
}

/** The lines of one item of a block sequence whose dash is at a column. */
export function itemLines(value: unknown, indent: number, layout: TextLayout): string[] {
  const dash = `${' '.repeat(indent)}-`;
  if (!isMapping(value) || isInline(value)) return [`${dash} ${renderInline(value, layout)}`];
  const [first = '', ...rest] = blockLines(value, indent + layout.gap, layout);
  return [`${dash}${' '.repeat(layout.gap - 1)}${first.trimStart()}`, ...rest];
}

/** The lines of a mapping or a list that holds something, in block style. */
export function blockLines(value: unknown, indent: number, layout: TextLayout): string[] {
  return Array.isArray(value)
    ? value.flatMap((item) => itemLines(item, indent, layout))
    : Object.entries(value as object).flatMap(([key, held]) =>
        pairLines(key, held, indent, layout),
      );
}
