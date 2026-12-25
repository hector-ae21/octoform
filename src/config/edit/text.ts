/** Editing the text of one YAML file without writing the rest of it again. */

import { isDeepStrictEqual } from 'node:util';
import { isMap, isSeq, parseDocument } from 'yaml';
import type { Document, Pair, YAMLMap, YAMLSeq } from 'yaml';
import { external } from '../../report/format.js';
import { applyEdit, isMapping, keyOf, namedEntry, sameItem, valueAt } from './data.js';
import { append, replaceItem, replaceValue, writeRoot } from './insert.js';
import { layoutOf, lineOf, startOf } from './layout.js';
import { Refused } from './refused.js';
import { removeItems, removeLast } from './remove.js';
import { isEmptyNode, walk } from './walk.js';
import type {
  EditOperation,
  EditStep,
  TextEditResult,
  TextLayout,
  TextSplice,
  WalkFrame,
  WalkResult,
} from '../../types/index.js';

const BOM = '\uFEFF';

function read(text: string): Document.Parsed {
  return parseDocument(text, { keepSourceTokens: true, logLevel: 'error' });
}

function plainData(document: Document): unknown {
  return document.toJS() ?? {};
}

/** Refuse a value that a configuration file cannot hold. */
function checkValue(value: unknown): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) return value.forEach(checkValue);
  if (isMapping(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.values(value).forEach(checkValue);
  }
  throw new Refused('unsupported-value', 'the value cannot be written in a configuration file');
}

/** A list of numbers is only set whole: an item typed as text is not one of its items. */
function refuseNumbers(data: unknown, steps: readonly EditStep[], value: unknown): void {
  const held = valueAt(data, steps);
  if (
    typeof value === 'number' ||
    (Array.isArray(held) && held.some((item) => typeof item === 'number'))
  ) {
    throw new Refused(
      'unsupported-value',
      'add and remove do not work on a list of numbers, so set the whole list',
    );
  }
}

/** The value of an entry that is being set, which has to keep the name of its key. */
function entryValue(value: unknown, step: EditStep & { kind: 'entry' }): unknown {
  const entry = namedEntry(value, step);
  if (!isMapping(entry)) {
    throw new Refused(
      'unsupported-value',
      `"${external(step.name)}" is an entry, set to a mapping`,
    );
  }
  const written = step.identity.written(entry);
  if (
    written === undefined ||
    step.identity.same(String(written)) !== step.identity.named(step.name)
  ) {
    throw new Refused(
      'name-mismatch',
      `the value set for "${external(step.name)}" is named something else`,
    );
  }
  return entry;
}

/** What the collection holding the first of the missing steps gets for it. */
function wrap(steps: readonly EditStep[], value: unknown): unknown {
  const [step, ...rest] = steps;
  if (!step) return value;
  if (step.kind === 'key') return Object.fromEntries([[step.name, wrap(rest, value)]]);
  if (rest.length === 0) return [entryValue(value, step)];
  if (!step.identity.creates(step.name)) {
    throw new Refused(
      'unsupported-value',
      `no entry can be created from the name "${external(step.name)}"`,
    );
  }
  const under = wrap(rest, value) as Record<string, unknown>;
  return [{ [step.identity.field]: step.name, ...under }];
}

/** Write what is not there yet, where the path stops. */
function create(
  text: string,
  found: WalkResult,
  steps: readonly EditStep[],
  value: unknown,
  layout: TextLayout,
): TextSplice[] {
  const { frames, node, depth } = found;
  if (isEmptyNode(node)) {
    const holder = frames.at(-1);
    const content = wrap(steps.slice(depth), value);
    if (!holder) {
      if (node) {
        throw new Refused('unsupported-layout', 'the file holds an explicit null', 1);
      }
      return writeRoot(text, content, layout);
    }
    return isMap(holder.node)
      ? replaceValue(text, holder.node, holder.node.items[holder.index] as Pair, content, layout)
      : replaceItem(text, holder.node as YAMLSeq, holder.index, content, layout);
  }
  const step = steps[depth] as EditStep;
  const content = wrap(steps.slice(depth), value) as Record<string, unknown> | unknown[];
  return step.kind === 'key'
    ? append(
        text,
        node as YAMLMap,
        step.name,
        (content as Record<string, unknown>)[step.name],
        layout,
      )
    : append(text, node as YAMLSeq, undefined, (content as unknown[])[0], layout);
}

/** Change what is there. */
function change(
  text: string,
  found: WalkResult,
  data: unknown,
  steps: readonly EditStep[],
  edit: EditOperation,
  keep: number,
  layout: TextLayout,
): TextSplice[] {
  const { frames, node } = found;
  const step = steps.at(-1) as EditStep;
  const holder = frames.at(-1) as WalkFrame;
  const replace = (value: unknown): TextSplice[] =>
    isMap(holder.node)
      ? replaceValue(text, holder.node, holder.node.items[holder.index] as Pair, value, layout)
      : replaceItem(text, holder.node as YAMLSeq, holder.index, value, layout);

  if (edit.op === 'unset') return removeLast(text, frames, keep, layout);
  if (edit.op === 'set') {
    return replace(step.kind === 'entry' ? entryValue(edit.value, step) : edit.value);
  }
  if (isEmptyNode(node)) return replace([edit.value]);
  if (!isSeq(node)) {
    throw new Refused(
      'not-a-collection',
      `"${external(step.name)}" does not hold a list`,
      lineOf(text, startOf(node)),
    );
  }
  if (edit.op === 'add') return append(text, node, undefined, edit.value, layout);
  const items = valueAt(data, steps) as unknown[];
  const indexes = items.flatMap((item, index) =>
    sameItem(steps, item, edit.value) ? [index] : [],
  );
  return removeItems(text, holder, node, indexes, layout);
}

function spliced(text: string, splices: readonly TextSplice[]): string {
  let out = '';
  let cursor = 0;
  for (const splice of [...splices].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (splice.start < cursor) {
      throw new Refused('unsafe', 'could not edit safely');
    }
    out += text.slice(cursor, splice.start) + splice.text;
    cursor = splice.end;
  }
  return out + text.slice(cursor);
}

/** The result on plain data, and with each mapping the removal could drop along with its key. */
function acceptable(data: unknown, steps: readonly EditStep[], keep: number): unknown[] {
  const found = [data];
  let current = data;
  for (let length = steps.length - 1; length > keep; length -= 1) {
    const path = steps.slice(0, length);
    const held = valueAt(current, path);
    if (!isMapping(held) || Object.keys(held).length > 0) continue;
    current = without(current, path);
    found.push(current);
  }
  return found;
}

/** A document without the key a path of keys ends at. */
function without(data: unknown, steps: readonly EditStep[]): unknown {
  const [step, ...rest] = steps;
  if (!step) return data;
  if (step.kind === 'entry') {
    const list = data as unknown[];
    const at = list.findIndex((entry) => valueAt([entry], [step]) !== undefined);
    return list.map((entry, i) => (i === at ? without(entry, rest) : entry));
  }
  const mapping = data as Record<string, unknown>;
  const key = keyOf(Object.keys(mapping), step) as string;
  return Object.fromEntries(
    Object.entries(mapping).flatMap(([name, value]) =>
      name !== key ? [[name, value]] : rest.length === 0 ? [] : [[name, without(value, rest)]],
    ),
  );
}

/**
 * Edit one value of a YAML file.
 *
 * Every byte outside the edited value, or outside the lines that are inserted or
 * removed, stays as it was. What is missing on the way is created in block
 * style, and what is inside a flow collection stays flow. A block mapping that a
 * removal would leave as `key:` with nothing loses that line too, up to the
 * first `keep` steps, where it is written as `{}`; a list left with nothing is
 * written as `[]`, and so are flow collections, which stay. Comments on their own
 * lines above what is removed stay. An edit that says nothing new returns the
 * text unchanged.
 *
 * The result is parsed again and has to hold the old data with the edit applied
 * to it; otherwise the edit is refused.
 *
 * @param raw - The text of the file.
 * @param steps - The path from the root of the document.
 * @param edit - What to do at the end of the path.
 * @param options - `keep` is the number of leading steps never removed.
 */
export function editYaml(
  raw: string,
  steps: readonly EditStep[],
  edit: EditOperation,
  options: { readonly keep?: number } = {},
): TextEditResult {
  const bom = raw.startsWith(BOM) ? BOM : '';
  const text = raw.slice(bom.length);
  const keep = options.keep ?? 0;
  try {
    const document = read(text);
    const [error] = document.errors;
    if (error) {
      const several = error.code === 'MULTIPLE_DOCS';
      throw new Refused(
        several ? 'several-documents' : 'parse-error',
        several ? 'the file holds several documents' : 'the file is not valid YAML',
        error.linePos?.[0].line ?? lineOf(text, error.pos[0]),
      );
    }
    if (steps.length === 0) throw new Refused('unsupported-value', 'there is no key to edit');
    if (edit.op !== 'unset') checkValue(edit.value);

    const data = plainData(document);
    if (edit.op === 'add' || edit.op === 'remove') refuseNumbers(data, steps, edit.value);
    const found = walk(text, document.contents, data, steps);
    const expected = applyEdit(data, steps, edit);
    const there = found.depth === steps.length;
    if (there && (edit.op === 'add' || edit.op === 'remove') && !isEmptyNode(found.node)) {
      if (!isSeq(found.node)) {
        throw new Refused(
          'not-a-collection',
          `"${external((steps.at(-1) as EditStep).name)}" does not hold a list`,
          lineOf(text, startOf(found.node)),
        );
      }
    }
    if (isDeepStrictEqual(expected, data)) return { ok: true, text: raw };

    const layout = layoutOf(text, document);
    const splices = there
      ? change(text, found, data, steps, edit, keep, layout)
      : create(text, found, steps, edit.op === 'add' ? [edit.value] : valueOf(edit), layout);
    const result = spliced(text, splices);

    const again = read(result);
    const held = again.errors.length === 0 ? plainData(again) : undefined;
    if (!acceptable(expected, steps, keep).some((value) => isDeepStrictEqual(held, value))) {
      throw new Refused('unsafe', 'could not edit safely');
    }
    return { ok: true, text: bom + result };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, refusal: error.refusal };
    throw error;
  }
}

/** The value `set` writes; the other operations never create what is missing. */
function valueOf(edit: EditOperation): unknown {
  return edit.op === 'set' ? edit.value : undefined;
}
